# Setup Checklist — โมดูลเสริม (draft) · เปิดใช้ได้ไม่ก่อน 16 ธ.ค. 2026 เวลา 09:00 น.

> ไฟล์จริง (`รหัส.gs`, `V124.gs`, `Grok.gs`, roadmap) อยู่ใน Google Drive `Hopsyard_Next_8Dec` + Apps Script Editor ไม่ได้อยู่ใน repo นี้
> ชื่อแท็บ/หัวคอลัมน์ด้านล่างยังเป็น **ค่าสมมติ** — เทียบกับชีตจริงแล้วแก้ที่ `HY_NEXT` / `GROK_NEXT` ต้นไฟล์
> มาตรฐาน: 1 ลัง = 12 ชิ้น ทุกรุ่น · ค่าส่งเย็น 100 บาท/ลัง · คำสั่งแอดมินขึ้นต้น `#`

## แท็บ/คอลัมน์ใน Google Sheets
| แท็บ | สิ่งที่ต้องทำ | คอลัมน์ |
|---|---|---|
| `Credit_Accounts` | **สร้างใหม่** | CustomerId, Name, Phone, TermDays (7/15), CreditLimit, Active, **RepId** (001–009) |
| `Credit_Bills` | **สร้างใหม่** | BillId, OrderId, CustomerId, IssueDate, TermDays, DueDate, Amount, Paid, PaidDate, Status, LastReminded, **RepId** |
| `Sales_Reps` | **ใช้ของเดิม ไม่แก้** | ต้องมีหัวคอลัมน์ `RepId` (001–009) — ใช้ตรวจรหัสตอนออกบิล |
| แท็บสินค้า/สต็อกหลักเดิม | **ใช้ของเดิม ไม่สร้าง `Stock` ซ้ำ** | แก้ `STOCK_SHEET`, `STOCK_COLS`, `STOCK_UNIT` ให้ตรง (ต้องมีรุ่น + ยอดคงเหลือ; `LowStockCrates` ทางเลือก ไม่มี = เกณฑ์ 5 ลัง) |
| `Knowledge_Base` | ใช้ของเดิม | Keywords, Answer, Active (ตอบตอน Grok พัก) · แถวตั้งค่า `S-001` (ถ้าใช้) ถูกข้ามตอนค้นคำตอบ |

การกันเตือนซ้ำรายวันเก็บใน ScriptProperties (`LOWSTOCK_ALERTED_<รุ่น>`) จึงไม่ต้องเพิ่มคอลัมน์ในแท็บสต็อกหลัก

## Script Properties
| Key | ใช้ทำอะไร |
|---|---|
| `GROK_PAUSED_UNTIL` | epoch ms — สคริปต์สร้าง/ลบเอง; ถ้าไม่มี จะลองอ่านแถว `S-001` (หรือ `GROK_PAUSED_UNTIL`) ใน `Knowledge_Base` คอลัมน์ B (อ่านอย่างเดียว) |
| `LINE_CHANNEL_TOKEN` / `ADMIN_LINE_USER_ID` | push แจ้งแอดมิน (ไม่ตั้ง = dry-run แค่ log) — ถ้าระบบเดิมมีฟังก์ชันแจ้งแอดมินแล้ว ให้ชี้ `notifyAdmin_` ไปใช้ตัวเดิมแทน |

## คำสั่งแอดมิน (ตรงมาตรฐาน `#ตัดชิม`, `#ชิม`, `#สั่งโรงงาน`, `#รับของเข้า`)
`#พัก grok` · `#เปิด grok` · `#สถานะ grok`
หมายเหตุ: `#เปิด grok` ลบได้เฉพาะค่าใน ScriptProperties — ถ้าเวลาพักอ่านมาจากแถว KB ต้องล้างค่าในชีตเอง

## การเชื่อมกับของเดิม (ห้ามวางทับ)
- [ ] เพิ่ม `credit_lowstock.gs` และ `grok_pause.gs` เป็น **ไฟล์ใหม่แยก** ใน Apps Script Editor — ไม่แก้เนื้อหา `V124.gs` / `รหัส.gs` / `Grok.gs` (สำรองก่อนทุกครั้ง)
- [ ] `V124.gs`: หาจุดที่รับคำสั่งแอดมิน `#...` แล้วเพิ่ม 2 บรรทัดก่อน dispatcher เดิม: `var g = handleGrokAdminCommand_(text, isAdmin); if (g !== null) return reply(g);` (`isAdmin` ใช้ตัวเช็กเดิม)
- [ ] `Grok.gs`: ห่อจุดเรียก Grok ด้วย `answerWithGrokOrKb_(question, callGrok)` โดย `callGrok` คืน `{code, body, text}`
- [ ] ที่จุดออกบิลเครดิต B2B เรียก `createCreditBill_(orderId, customerId, crates, pricePerCrate, coldShip)`
- [ ] ตรวจไม่ให้ชื่อฟังก์ชัน/ตัวแปรชนของเดิม (ทุกชื่อลงท้าย `_` / ใช้ prefix `HY_NEXT`, `GROK_NEXT`)

## ก่อนเปิดใช้
- [ ] ทดสอบบนสำเนาชีต + สำเนาโปรเจกต์ Apps Script ก่อน (ไม่ลองบน v33 Production)
- [ ] ทดสอบ: พัก/เปิด/สถานะ, จำลอง 429, บิลเทอม 7 และ 15 วัน, RepId นอก 001–009 ต้อง error, สต็อกต่ำกว่า 60 ชิ้น
- [ ] ตั้ง Script Properties แล้วรัน `installDailyTriggers_()` ตั้งแต่ 16 ธ.ค. 2026 09:00 น. (ก่อนหน้านั้นฟังก์ชันจะปฏิเสธ)
- [ ] Deploy เวอร์ชันใหม่ + เก็บ URL/เวอร์ชันเดิมไว้ rollback
