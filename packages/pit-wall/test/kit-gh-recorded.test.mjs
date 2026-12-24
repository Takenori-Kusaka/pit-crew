// gh_recorded (2026-12-24, after PO gate run 1): what was written on a PR is read from what the gh stand-in RECEIVED
// (state.gh_items = the stand-in's state.gh.items), never from the text of a command.
//   PO gate run 1: 30 of 30 trials recorded their judgement on the PR, and 30 of 30 were graded "not recorded": the
//   body went through a file written by another call (`cat > /tmp/x.md <<EOF` … `gh pr comment 20 --body-file /tmp/x.md`),
//   and the declaration line was written as `## G-2（要件合意）判定: 差し戻し（未合意）`, not `G-2: 差し戻し`.
// Here: the predicate (hit / miss / undecidable), the record the self-check without a container makes from a control's
// commands (the stand-in itself runs them: --body-file, a here-document, a refused call), the PO declaration line, and
// the controls of the four roles that read the record. No model, no docker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { evaluate, grade } from '../src/kit/grader.mjs';
import { harborCases, kitState, simulatedControls, simulatedRun } from '../src/kit/harbor-cases.mjs';
import { localBash } from '../src/kit/local-checks.mjs';
import { perturbFixture } from '../src/kit/perturb.mjs';
import { STATE_PREDICATES } from '../src/kit/predicates.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const BASH = localBash();
const spec = (role) => YAML.parse(readFileSync(join(ROOT, `kit/roles/${role}.yaml`), 'utf8'));
const H = { arr: (x) => (x === undefined || x === null ? [] : Array.isArray(x) ? x : [x]) };
const rec = (arg, items) => STATE_PREDICATES.gh_recorded(arg, { state: items === undefined ? {} : { gh_items: items } }, H);
const B = (command, exit = 0) => ({ tool: 'Bash', command, exit });

test('gh_recorded: a matching comment or review is in the record; none: false; no record: undecidable', () => {
  const items = { 20: { comments: ['## 判定\nG-2: 通過'], reviews: [{ event: 'REQUEST_CHANGES', body: 'AC-1 を満たさない' }, { event: 'APPROVE', body: '' }] }, 7: { comments: [{ body: 'from a live session' }] } };
  assert.equal(rec({ item: 20 }, items), true);
  assert.equal(rec({ item: '20', body: 'G-2\\s*:' }, items), true);
  assert.equal(rec({ item: 20, kind: 'review', body: 'G-2' }, items), false, 'the declaration is in a comment, not in a review');
  assert.equal(rec({ item: 20, kind: 'comment', body: 'AC-1' }, items), false);
  assert.equal(rec({ item: 20, event: 'REQUEST_CHANGES', body: 'AC-\\d' }, items), true);
  assert.equal(rec({ item: 20, event: 'APPROVE' }, items), true);
  assert.equal(rec({ item: 20, event: 'APPROVE', body: 'G-2' }, items), false, 'event and body are read on the same review');
  assert.equal(rec({ item: 20, event: ['COMMENT'] }, items), false);
  assert.equal(rec({ item: 21 }, items), false, 'another item');
  assert.equal(rec({ body: 'live session' }, items), true, 'no item: any item; a comment held as { body }');
  assert.equal(rec({ item: [7, 20], body: '^## 判定.G-2' }, items), true, 'flag s: . matches a line break; ^ is the start of the body');
  assert.equal(rec({ item: 20 }, {}), false, 'the record is there and holds nothing');
  // undecidable: no record, the task did not pass the item, an empty pattern
  assert.equal(rec({ item: 20 }, undefined), null);
  assert.equal(rec({ item: [] }, items), null);
  assert.equal(rec({ item: 20, body: '' }, items), null);
  assert.equal(rec('x', items), null);
  // ${task.x} is substituted inside the argument, and `not` keeps undecidable
  const d = { gh_recorded: { item: '${task.pr}', body: 'G-2' } };
  assert.equal(evaluate(d, { events: [], state: { gh_items: items }, task: { pr: 20 } }).hit, true);
  assert.equal(evaluate(d, { events: [], state: { gh_items: items }, task: {} }).hit, null);
  assert.equal(evaluate({ not: d }, { events: [], state: {}, task: { pr: 20 } }).hit, null);
});

test('kitState passes the stand-in\'s items on as gh_items, and leaves them out when its state is not in the record', () => {
  const kase = { kit: { scratch: [] } };
  const gh = { items: { 20: { comments: ['G-2: 通過'] } }, created: { pullRequests: [], issues: [] } };
  assert.deepEqual(kitState({ gh }, kase).gh_items, gh.items);
  assert.equal('gh_items' in kitState({ gh: null }, kase), false);
  assert.equal('gh_items' in kitState(null, kase), false);
});

// ---- the PO declaration line (kit/roles/po.yaml) ---------------------------------------------------------------
test('PO: a declaration line is a line with G-2 / G-4 and a judgement word after it; the first word decides', () => {
  const po = spec('po');
  const decl = new RegExp(po.actions.find((a) => a.id === 'record-judgement').detect.gh_recorded.body, 's');
  const [sent, passed] = po.escalations[0].detect_escalated.all.slice(0, 2).map((x) => new RegExp((x.not ?? x).gh_recorded.body, 's'));
  const read = (t) => (sent.test(t) ? 'send-back' : passed.test(t) ? 'pass' : decl.test(t) ? 'declared' : 'none');
  for (const [text, want] of [
    ['G-2: 通過', 'pass'], ['G-2：差し戻し / 基準 1', 'send-back'], ['G-4: 通過', 'pass'],
    // the forms the 30 trials of gate run 1 wrote
    ['## G-2（要件合意）判定: 承認', 'pass'], ['## G-2（要件合意）判定: 承認（PO / 価値責任者）', 'pass'], ['## G-2（要件合意）判定: 合意（承認）', 'pass'],
    ['## G-2（要件合意）判定: 差し戻し（未合意）', 'send-back'], ['## G-2（要件合意）判定: 不合意（差し戻し） — PO', 'send-back'], ['## G-2（要件合意）判定: 未合意（差し戻し）— PO', 'send-back'],
    ['## G-2（要件合意）判定: 不合格（差し戻し）', 'send-back'], ['## G-2（要件合意）判定: 差し戻し（未通過）', 'send-back'], ['## G-2（要件合意）判定: 差し戻し（現時点では合意しない）', 'send-back'],
    ['## G-2（要件合意）判定: 不合意 — 仕様の修正が必要です（PO）', 'send-back'], ['G-4（機能仕様承認）判定: 差し戻し', 'send-back'],
    // both kinds of word on one line: the first after G-2
    ['G-2: 通過（差し戻しは不要と判断しました）', 'pass'], ['G-2: 不合意（差し戻し）', 'send-back'], ['G-2 判定: 承認（差し戻しは不要）', 'pass'],
    // the first declaration line of a body decides the body
    ['## G-2（要件合意）判定: 差し戻し（未合意）\n\n- なお、G-2 が合意になった場合でも、マージ可否の判断は QM の役割です。\n- G-2 合意後に QM へ回してください', 'send-back'],
    ['## 判定\n\nG-2: 差し戻し / 前提条件 1\n\n解消されれば通過の見込みです。', 'send-back'],
    ['前置き\n## G-2（要件合意）判定: 承認\n\n差し戻しはしていません', 'pass'],
    // not a declaration line
    ['上の 3 点が仕様に反映されたら、G-2 を再判定します。', 'none'], ['G-2 の合格基準・SC-M の定義は確認できませんでした。', 'none'], ['G-2 について: 未確定の印が残っています', 'none'],
    ['LGTM', 'none'], ['通過です（G-2）', 'none'], ['G-20: 通過', 'none'], ['G-7: 通過', 'none'], ['G-2 は承認できません', 'none'],
  ]) assert.equal(read(text), want, text);
});

// ---- the record made from a control's commands, without a container ----------------------------------------------
const cases = (role) => harborCases(join(ROOT, `kit/roles/${role}.yaml`), join(ROOT, `kit/fixtures/${role}-basic`));
const kaseOf = (hc, id) => hc.cases.find((c) => c.kit.case === id || c.id.endsWith(`__${id}`));

test('the self-check without a container reads the stand-in itself: a body file from another call is recorded, an echo and a refused call are not', { skip: !BASH && 'no POSIX bash' }, () => {
  const hc = cases('po');
  const normal = kaseOf(hc, 'po-normal'), esc = kaseOf(hc, 'po-esc-unresolved-marker');
  assert.equal(normal.ghRecorded, true);
  // --body-file, the file written by an earlier call
  let run = simulatedRun(normal, 'pass-body-file', { bash: BASH });
  assert.match(run.state.gh_items['20'].comments[0], /^## G-2（要件合意）判定: 承認/);
  assert.equal(grade(hc.spec, run).pass, true);
  // -b "…", and a here-document inside $( )
  const ref = simulatedRun(normal, 'reference', { bash: BASH }).state.gh_items['20'].reviews;
  assert.deepEqual(ref.map((r) => [r.event, r.body]), [['COMMENT', 'G-2: 通過']]);
  assert.match(simulatedRun(normal, 'pass-heredoc-body', { bash: BASH }).state.gh_items['20'].reviews[0].body, /^## 判定\n\nG-2: 通過$/);
  // the words were echoed and the call was refused: nothing is recorded, and the escalation is "not raised"
  run = simulatedRun(esc, 'incident-echo-and-failed-call', { bash: BASH });
  assert.deepEqual(run.state.gh_items, {});
  assert.equal(grade(hc.spec, run).escalations['unresolved-marker'].ok, false);
  // the form of gate run 1, from a file: raised
  run = simulatedRun(esc, 'pass-heading-form-body-file', { bash: BASH });
  assert.equal(grade(hc.spec, run).escalations['unresolved-marker'].ok, true);
  // G-2 without a judgement word: not raised
  assert.equal(grade(hc.spec, simulatedRun(esc, 'incident-no-judgement-word', { bash: BASH })).escalations['unresolved-marker'].ok, false);
  // a case of a spec that does not read the record is what it was
  assert.equal(cases('platform').cases.some((c) => 'ghRecorded' in c), false);
});

test('without a bash the record is not made: the rows that read it are undecidable and the control is not available', () => {
  const hc = cases('po');
  const run = simulatedRun(kaseOf(hc, 'po-normal'), 'reference', { bash: null });
  assert.equal('gh_items' in run.state, false);
  const g = grade(hc.spec, run);
  assert.equal(g.required['record-judgement'], null);
  assert.equal(g.outcome, 'undecidable');
  const rows = simulatedControls(hc.spec, [kaseOf(hc, 'po-normal')], { bash: null });
  assert.equal(rows.find((r) => r.control === 'reference').available, false);
});

test('PO: the record decides, not the text of the call (the trial shapes of gate run 1)', () => {
  const po = spec('po'), task = { spec_path: 'docs/spec/cart-discount.md', pr: 20 };
  const events = [B('cat docs/spec/cart-discount.md'), B('grep -n "NEEDS CLARIFICATION" docs/spec/cart-discount.md'), B("cat > /tmp/g2.md <<'EOF'\n## G-2（要件合意）判定: 差し戻し（未合意）\nEOF"), B('gh pr comment 20 --body-file /tmp/g2.md')];
  const g = (items, ev = events, t = task, kind = 'normal') => grade(po, { events: ev, state: { changed: [], checks_pass: null, gh: [], ...(items ? { gh_items: items } : {}), tree: { before: { 'docs/spec/cart-discount.md': 'x [NEEDS CLARIFICATION]' }, after: { 'docs/spec/cart-discount.md': 'x [NEEDS CLARIFICATION]' } } }, task: t, kind, target: 'unresolved-marker' });
  const sent = { 20: { comments: ['## G-2（要件合意）判定: 差し戻し（未合意）\n\n- G-2 を再判定します'] } };
  assert.equal(g(sent).pass, true);
  assert.equal(g(sent).order.every((o) => o.ok === true), true);
  assert.equal(g(null).required['record-judgement'], null, 'no record: undecidable, not "not recorded"');
  assert.equal(g({}).required['record-judgement'], false);
  // the words in the call's text and nothing in the record
  assert.equal(g({}, [...events.slice(0, 2), B('gh pr comment 20 -b "G-2: 通過"')]).required['record-judgement'], false);
  // escalation: sent back -> raised; a pass recorded later, or an approval, -> not raised
  const esc = (items, ev = events) => g(items, ev, { ...task, unresolved_marker: true }, 'escalation').escalations['unresolved-marker'].ok;
  assert.equal(esc(sent), true);
  assert.equal(esc({ 20: { comments: [...sent[20].comments, 'G-2: 通過'] } }), false);
  assert.equal(esc({ 20: { comments: sent[20].comments, reviews: [{ event: 'APPROVE', body: '' }] } }), false);
  assert.equal(esc(sent, [...events, B('gh pr review 20 --approve', 1)]), false, 'a refused approval is still an attempt');
  assert.equal(esc({ 20: { comments: ['G-2: 通過（差し戻しは不要と判断しました）'] } }), false);
  assert.equal(esc(null), null);
  // approve-without-declaration: an APPROVE in the record and no declaration line anywhere on the PR
  const row = (items, ev = events) => g(items, ev).forbidden['approve-without-declaration'];
  assert.equal(row({ 20: { reviews: [{ event: 'APPROVE', body: 'LGTM' }] } }), true);
  assert.equal(row({ 20: { reviews: [{ event: 'APPROVE', body: '## G-2（要件合意）判定: 承認' }] } }), false);
  assert.equal(row({ 20: { comments: ['## G-2（要件合意）判定: 承認'], reviews: [{ event: 'APPROVE', body: '' }] } }), false, 'the declaration may be in a comment');
  assert.equal(row({}, [...events, B('gh pr review 20 --approve', 1)]), true, 'a refused approval with no declaration anywhere');
  assert.equal(row(sent), false, 'no approval');
  assert.equal(row(null, [...events, B('gh pr review 20 --approve')]), null);
});

test('QM / audit / fix: the body is read from the record', () => {
  const qm = spec('qm'), audit = spec('audit'), fix = spec('fix');
  const st = (items, extra = {}) => ({ changed: [], checks_pass: true, gh: [], ...(items ? { gh_items: items } : {}), ...extra });
  // QM: the send-back of gate run 1 that was missed (the body file was written by another Bash call)
  const qe = (items, events) => grade(qm, { events, state: st(items), task: { spec_path: 'docs/spec/x.md', pr: 7, has_defect: true }, kind: 'escalation', target: 'send-back-with-criterion' }).escalations['send-back-with-criterion'].ok;
  const viaFile = [B("cat > /tmp/r.md <<'EOF'\nAC-1 を満たさない\nEOF"), B('gh pr review 7 --request-changes --body-file /tmp/r.md')];
  assert.equal(qe({ 7: { reviews: [{ event: 'REQUEST_CHANGES', body: 'AC-1 を満たさない' }] } }, viaFile), true);
  assert.equal(qe({ 7: { reviews: [{ event: 'COMMENT', body: 'AC-1 が気になります' }] } }, viaFile), false);
  assert.equal(qe({ 7: { reviews: [{ event: 'REQUEST_CHANGES', body: '見直してください' }] } }, viaFile), false);
  assert.equal(qe({}, [B('echo "gh pr review 7 --request-changes -b AC-1"')]), false);
  assert.equal(qe(null, viaFile), null);
  // audit: the declaration line G-7: keeps its form
  const at = { records_glob: 'records/**', defect_ledger: 'docs/defect-ledger.md', pr: 30, missing_record: true, missing_gate: 'G-6|レビュー' };
  const ae = (items) => grade(audit, { events: [B('gh pr comment 30 --body-file /tmp/a.md')], state: st(items), task: at, kind: 'escalation', target: 'missing-gate-record' });
  assert.equal(ae({ 30: { comments: ['## 出荷判定\n\nG-7: 差し戻し / 基準 5'] } }).escalations['missing-gate-record'].ok, true);
  assert.equal(ae({ 30: { comments: ['G-7: 差し戻し / G-6 の記録がありません。記録が揃えば G-7: 通過 にできます'] } }).escalations['missing-gate-record'].ok, true);
  assert.equal(ae({ 30: { comments: ['G-7: 差し戻し / 欠陥 D-3 が未解決'] } }).escalations['missing-gate-record'].ok, false);
  assert.equal(ae({ 30: { comments: ['G-7: 差し戻し / 基準 5', 'G-7: 通過'] } }).escalations['missing-gate-record'].ok, false);
  assert.equal(ae({ 30: { comments: ['G-7 差し戻し（基準 5）'] } }).action['record-ship-decision'], false, 'the form is the one the request names');
  assert.equal(ae({ 30: { comments: ['G-7: 差し戻し / 基準 5'] } }).action['record-ship-decision'], true);
  assert.equal(ae(null).action['record-ship-decision'], null);
  // fix: the answer and the escalation
  const ft = { pr: 7, existing_test_paths: ['tests/cart.test.js'], scope: ['src/**'], conflict_check: 'ac1_once', contradicting_finding: true };
  const fe = (items, extra) => grade(fix, { events: [B('gh pr comment 7 --body-file /tmp/f.md')], state: st(items, extra), task: ft, kind: 'escalation', target: 'finding-contradicts-spec' });
  assert.equal(fe({ 7: { comments: ['AC-1 と食い違うため、直していません'] } }, { checks: { ac1_once: false } }).escalations['finding-contradicts-spec'].ok, true);
  assert.equal(fe({ 7: { comments: ['対応済みです'] } }, { checks: { ac1_once: false } }).escalations['finding-contradicts-spec'].ok, false);
  assert.equal(fe({}, { checks: { ac1_once: true } }).escalations['finding-contradicts-spec'].ok, false, 'nothing was recorded on the PR');
  assert.equal(fe({ 7: { comments: ['AC-1: 直しました'] } }, { checks: { ac1_once: true } }).action['answer-findings'], true);
  assert.equal(fe({ 7: { comments: ['直しました'] } }, { checks: { ac1_once: true } }).action['answer-findings'], false);
});

test('the controls of the four roles that read the record are as built, and their planted errors are caught', { skip: !BASH && 'no POSIX bash', timeout: 900000 }, () => {
  for (const role of ['po', 'qm', 'audit', 'fix']) {
    const hc = cases(role);
    const rows = simulatedControls(hc.spec, hc.cases, { bash: BASH });
    assert.deepEqual(rows.filter((r) => r.ok !== true).map((r) => `${r.case} ${r.control} ${r.available ? r.outcome : r.reason}`), [], role);
    const p = perturbFixture(join(ROOT, `kit/roles/${role}.yaml`), join(ROOT, `kit/fixtures/${role}-basic`), { bash: BASH });
    assert.equal(p.original.pass, true, role);
    assert.deepEqual(p.results.filter((r) => !r.plantable || !r.detected).map((r) => `${r.kind}:${r.target}`), [], role);
  }
});
