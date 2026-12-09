# Setup Checklist — โมดูลเสริม (draft) · เปิดใช้ได้ไม่ก่อน 16 ธ.ค. 2026

> ⚠️ ไม่พบ `next/roadmap_v12_4.md` / `roadmap_v12_5.md` ใน repo → ชื่อแท็บ/คอลัมน์/เกณฑ์ด้านล่างเป็น **ข้อสมมติ** ให้พีทเทียบกับ roadmap ก่อนใช้
> มาตรฐาน: 1 ลัง = 12 ชิ้น ทุกรุ่น · ค่าส่งเย็น 100 บาท/ลัง · สต็อกเก็บเป็น "ชิ้น"

## แท็บ/คอลัมน์ที่ต้องเพิ่มใน Google Sheets
| แท็บ | คอลัมน์ (ตามลำดับ) | หมายเหตุ |
|---|---|---|
| `Credit_Accounts` (ใหม่) | CustomerId, Name, Phone, TermDays (7/15), CreditLimit, Active (TRUE/FALSE) | ลูกค้า B2B ที่อนุมัติเครดิต |
| `Credit_Bills` (ใหม่) | BillId, OrderId, CustomerId, IssueDate, TermDays, DueDate, Amount, Paid, PaidDate, Status, LastReminded | สคริปต์เติม DueDate/Status เอง |
| `Stock` (ใหม่ หรือเพิ่มคอลัมน์ในแท็บเดิม) | Model, Name, OnHandPieces, LowStockCrates, LastAlerted | เกณฑ์ว่าง = 5 ลัง (60 ชิ้น) |
| `Knowledge_Base` (ใหม่ หรือใช้ของเดิม) | Keywords (คั่น `,`), Answer, Active | ใช้ตอบตอน Grok พัก/โควตาเต็ม |

## Script Properties
| Key | ใช้ทำอะไร |
|---|---|
| `GROK_PAUSED_UNTIL` | สคริปต์สร้าง/ลบเอง (epoch ms) ไม่ต้องตั้งมือ |
| `LINE_CHANNEL_TOKEN` | token สำหรับ push แจ้งแอดมิน (ไม่ตั้ง = dry-run แค่ log) |
| `ADMIN_LINE_USER_ID` | LINE userId แอดมินที่รับแจ้งเตือน |

## ขั้นตอนก่อนเปิดใช้ (ห้ามทำก่อน 16 ธ.ค. 2026)
- [ ] เทียบชื่อแท็บ/คอลัมน์/เกณฑ์ กับ roadmap v12.4 / v12.5
- [ ] ทำสำเนาชีต + โปรเจกต์ Apps Script ไปทดสอบ (ไม่ทดสอบบน Production v33)
- [ ] สร้างแท็บ/คอลัมน์ตามตาราง, ใส่ข้อมูลทดสอบ 7 วัน และ 15 วัน
- [ ] เพิ่ม `credit_lowstock.gs`, `grok_pause.gs` เป็นไฟล์แยก (ไม่แก้ `รหัส.gs`)
- [ ] ใน `รหัส.gs`: ห่อจุดเรียก Grok ด้วย `answerWithGrokOrKb_` และเรียก `handleGrokAdminCommand_` ก่อน flow เดิม (แก้เล็กที่สุด, ทำหลังสำรองไฟล์)
- [ ] ทดสอบ: พัก/เปิด/สถานะ, จำลอง 429, บิลครบ 7/15 วัน, สต็อกต่ำกว่า 60 ชิ้น
- [ ] ตั้ง `LINE_CHANNEL_TOKEN`, `ADMIN_LINE_USER_ID` แล้วรัน `installDailyTriggers_()` (08:00 น.)
- [ ] Deploy เวอร์ชันใหม่ + เก็บ URL เดิมเป็น rollback
