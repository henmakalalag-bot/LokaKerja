# Security Specification — LokaKerja Firestore Rules

## 1. Data Invariants
1. Profil pribadi (`users/{userId}`) mengandung email dan hanya boleh dibaca atau diubah oleh pemilik (`userId == request.auth.uid`), tanpa operasi `list`.
2. Profil publik (`users_public/{userId}`) tidak memuat PII (tanpa email/telepon/alamat) dan hanya dapat ditulis oleh pemilik (`uid == request.auth.uid`).
3. Dokumen kolaboratif (`documents/{docId}`) hanya dapat dibuat dengan `ownerId == request.auth.uid`, `lastEditedBy == request.auth.uid`, dan `createdAt == request.time`.
4. Subkoleksi komentar dan versi (`documents/{docId}/comments`, `documents/{docId}/versions`) selalu memverifikasi keberadaan dokumen induk dan hak akses (Master Gate).
5. Tugas (`tasks/{taskId}`) hanya bisa diubah penuh oleh pemilik, sedangkan penerima tugas (assignee) atau anggota tim pada tugas `team` hanya dapat memperbarui kolom status, catatan waktu, atau deskripsi yang diizinkan.
6. Log waktu (`timeEntries/{entryId}`) hanya bisa dibuat oleh `ownerId == request.auth.uid` dan wajib merujuk ke `taskId` yang benar-benar ada.
7. Notifikasi (`notifications/{notifId}`) bersifat pribadi; hanya `recipientId == request.auth.uid` yang dapat membaca, menandai terbaca, atau menghapus notifikasi miliknya.
8. Semua operasi tulis mewajibkan `request.auth.token.email_verified == true`.
9. Semua ID dokumen divalidasi dengan regex `^[a-zA-Z0-9_\-]+$` dan panjang maksimum 128 karakter.
10. Semua timestamp (`createdAt`, `updatedAt`) wajib sama dengan `request.time`.

## 2. The "Dirty Dozen" Payloads (Attack Vectors)
1. **Identity Spoofing on User Create**: `POST /users/victimUid` with `{ uid: "victimUid", email: "evil@x.com", role: "admin" }` -> DENIED (`userId != auth.uid` & invalid `role`).
2. **Self Privilege Escalation**: `PATCH /users/myUid` adding `{ role: "admin" }` -> DENIED (`affectedKeys().hasOnly()` & `role == 'member'`).
3. **PII Blanket Read**: `GET /users/otherUid` or `LIST /users` -> DENIED.
4. **Shadow Field Injection on Document**: `POST /documents/doc1` adding `{ isVerified: true }` -> DENIED (`hasOnly` rejects unknown key).
5. **Poisoned Document ID**: `POST /documents/<150-char-junk>` -> DENIED (`isValidId` fails).
6. **Spoofed Timestamp**: `POST /tasks/t1` with `createdAt: "2020-01-01T00:00:00Z"` -> DENIED (`createdAt != request.time`).
7. **Unverified Email Write**: Any write with `email_verified: false` -> DENIED.
8. **Cross-User Notification Read**: `GET /notifications/n1` where `recipientId != auth.uid` -> DENIED.
9. **Orphan Comment**: `POST /documents/nonexistent/comments/c1` -> DENIED (`exists` parent check fails).
10. **Owner Hijack on Update**: `PATCH /documents/doc1` changing `ownerId` -> DENIED (`ownerId == existing().ownerId`).
11. **Value Poisoning on Task**: `PATCH /tasks/t1` with `{ loggedMinutes: "unlimited" }` or `loggedMinutes: -50` -> DENIED (`isValidTask`).
12. **Blanket Private Doc Scrape**: `LIST /documents` without filtering private docs -> DENIED for docs where `visibility == 'private' && ownerId != auth.uid`.
