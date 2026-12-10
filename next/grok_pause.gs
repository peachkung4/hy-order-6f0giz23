/**
 * Hopsyard — ร่างปุ่มพัก Grok 6 ชั่วโมง (DRAFT, ยังไม่ใช่ Production)
 * เก็บสถานะใน Script Property: GROK_PAUSED_UNTIL (epoch ms)
 * พักอยู่ หรือโควตา Grok เต็ม → ตอบจากแท็บ Knowledge_Base แทน
 * ห้ามวางทับ/แก้ รหัส.gs / Grok.gs — คำสั่งแอดมินใช้ # ตามมาตรฐาน Hopsyard (#ตัดชิม, #ชิม, #สั่งโรงงาน, #รับของเข้า)
 */
var GROK_NEXT = {
  PAUSE_MS: 6 * 60 * 60 * 1000,
  PROP: 'GROK_PAUSED_UNTIL',
  KB_SHEET: 'Knowledge_Base',   // คอลัมน์: Keywords (คั่นด้วย , ) | Answer | Active
  FALLBACK_TEXT: 'ขออภัยค่ะ ตอนนี้ยังไม่มีคำตอบอัตโนมัติ แอดมินจะตอบกลับโดยเร็ว',
  CMD_PAUSE: '#พัก grok',
  CMD_RESUME: '#เปิด grok',
  CMD_STATUS: '#สถานะ grok',
  // ทางเลือกสำรอง: อ่านค่าจากแท็บ Knowledge_Base แถวตั้งค่าระบบ (ตรวจกับชีตจริง)
  KB_CFG_KEYS: ['S-001', 'GROK_PAUSED_UNTIL'],  // ค่าในคอลัมน์ A ที่ถือเป็นแถวตั้งค่า
  KB_CFG_VALUE_COL: 1                            // index คอลัมน์ที่เก็บค่า (0=A, 1=B)
};

function kbConfigRow_(values) {
  return values.filter(function (r) { return GROK_NEXT.KB_CFG_KEYS.indexOf(String(r[0]).trim()) >= 0; })[0];
}
/** อ่านเวลาพัก: ScriptProperties ก่อน → ไม่มีค่อยลองแถวตั้งค่าใน Knowledge_Base
 *  ค่าใน KB รับได้ทั้ง epoch ms หรือวันเวลา (Date / ข้อความ) — การเขียนค่าทำที่ ScriptProperties เท่านั้น */
function grokPausedUntil_() {
  var v = Number(PropertiesService.getScriptProperties().getProperty(GROK_NEXT.PROP)) || 0;
  if (v) return v;
  var sh = SpreadsheetApp.getActive().getSheetByName(GROK_NEXT.KB_SHEET);
  if (!sh) return 0;
  var row = kbConfigRow_(sh.getDataRange().getValues());
  if (!row) return 0;
  var raw = row[GROK_NEXT.KB_CFG_VALUE_COL];
  if (raw instanceof Date) return raw.getTime();
  var n = Number(raw);
  return n > 0 ? n : (new Date(raw).getTime() || 0);
}
function isGrokPaused_() { return Date.now() < grokPausedUntil_(); }

function pauseGrok_(ms) {
  var until = Date.now() + (ms || GROK_NEXT.PAUSE_MS);
  PropertiesService.getScriptProperties().setProperty(GROK_NEXT.PROP, String(until));
  return until;
}
function resumeGrok_() {
  PropertiesService.getScriptProperties().deleteProperty(GROK_NEXT.PROP);
  // หมายเหตุ: ถ้าค่าพักถูกเก็บในแถวตั้งค่า KB ให้ล้างค่านั้นเองในชีต (สคริปต์ไม่เขียนทับแถวระบบ)
}
function grokStatusText_() {
  if (!isGrokPaused_()) return 'Grok: เปิดใช้งานปกติ ✅';
  var left = Math.ceil((grokPausedUntil_() - Date.now()) / 60000);
  return 'Grok: พักอยู่ ⏸ (ถึง ' +
    Utilities.formatDate(new Date(grokPausedUntil_()), 'Asia/Bangkok', 'dd/MM HH:mm') +
    ', เหลือ ~' + Math.floor(left / 60) + ' ชม. ' + (left % 60) + ' นาที) — ตอบจาก Knowledge_Base';
}

/** จัดการคำสั่งแอดมิน; คืน string ถ้าเป็นคำสั่ง, null ถ้าไม่ใช่ (ให้ flow เดิมทำต่อ)
 *  isAdmin ต้องมาจากการเช็ก userId แอดมินใน รหัส.gs เดิม */
function handleGrokAdminCommand_(text, isAdmin) {
  var t = String(text || '').trim().toLowerCase();
  if ([GROK_NEXT.CMD_PAUSE, GROK_NEXT.CMD_RESUME, GROK_NEXT.CMD_STATUS].indexOf(t) < 0) return null;
  if (!isAdmin) return 'คำสั่งนี้ใช้ได้เฉพาะแอดมิน';
  if (t === GROK_NEXT.CMD_PAUSE) { pauseGrok_(); return 'พัก Grok 6 ชม. แล้ว ⏸\n' + grokStatusText_(); }
  if (t === GROK_NEXT.CMD_RESUME) { resumeGrok_(); return 'เปิด Grok แล้ว ✅'; }
  return grokStatusText_();
}

/** ตอบจาก Knowledge_Base: นับคีย์เวิร์ดที่ตรง เลือกแถวคะแนนสูงสุด */
function kbAnswer_(question) {
  var sh = SpreadsheetApp.getActive().getSheetByName(GROK_NEXT.KB_SHEET);
  if (!sh) return GROK_NEXT.FALLBACK_TEXT;
  var q = String(question || '').toLowerCase(), best = null, bestScore = 0;
  sh.getDataRange().getValues().slice(1).forEach(function (r) {
    if (GROK_NEXT.KB_CFG_KEYS.indexOf(String(r[0]).trim()) >= 0) return; // ข้ามแถวตั้งค่าระบบ
    if (r[2] === false) return;                                  // Active = FALSE ข้าม
    var score = String(r[0]).toLowerCase().split(',').reduce(function (n, k) {
      k = k.trim(); return n + (k && q.indexOf(k) >= 0 ? 1 : 0);
    }, 0);
    if (score > bestScore) { bestScore = score; best = r[1]; }
  });
  return best || GROK_NEXT.FALLBACK_TEXT;
}

/** โควตาเต็ม/ถูก rate-limit? (HTTP 429 หรือข้อความ quota) */
function isGrokQuotaError_(code, body) {
  return code === 429 || /quota|rate.?limit|exceeded|insufficient/i.test(String(body || ''));
}

/** ตัวห่อหลัก: ใช้แทนจุดที่เรียก Grok เดิม
 *  callGrok = function(question) -> {code, body, text} (ฟังก์ชันเดิมใน รหัส.gs ห่อเอง) */
function answerWithGrokOrKb_(question, callGrok) {
  if (isGrokPaused_()) return kbAnswer_(question);
  try {
    var r = callGrok(question);
    if (r && isGrokQuotaError_(r.code, r.body)) {
      pauseGrok_();                                              // โควตาเต็ม → พักอัตโนมัติ 6 ชม.
      notifyAdmin_ && notifyAdmin_('⏸ โควตา Grok เต็ม — พักอัตโนมัติ 6 ชม. สลับไป Knowledge_Base');
      return kbAnswer_(question);
    }
    return (r && r.text) ? r.text : kbAnswer_(question);
  } catch (e) {
    return kbAnswer_(question);                                  // error อื่น → ไม่ตั้งพัก แต่ตอบจาก KB รอบนี้
  }
}
