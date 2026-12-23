# Security Specification — Buku Induk Digital (Firestore)

## 1. Data Invariants
1. **Default Deny**: No collection or path is readable or writable unless explicitly matched and authorized.
2. **Verified Identity**: Every authenticated read/write requires `request.auth != null && request.auth.token.email_verified == true`.
3. **Bootstrapped Super Admin**: Only `muhsakir844@gmail.com` with `email_verified == true` is bootstrapped as `super_admin`.
4. **No Self-Role Escalation**: A non-bootstrapped user creating `/user_profiles/{uid}` can ONLY create `role_key: 'pending'` with `is_active: false`. They can NEVER modify `role_key`, `role_id`, `is_active`, or `assigned_rombel_id`.
5. **PII Isolation**:
   - `/user_profiles/{uid}` is readable ONLY by the owner or `super_admin`. List is `super_admin` only.
   - `/students/{studentId}` (contains NIK, KK, birth certificate, phone, address, family data) is readable/listable ONLY by `admin`, `operator`, or the assigned `wali_kelas` matching `resource.data.current_rombel_id == getProfile().assigned_rombel_id`.
6. **Master Gate**: `/students/{studentId}/documents/{docId}` and `/students/{studentId}/rombel_history/{historyId}` verify parent `/students/{studentId}` exists and inherit parent RBAC.
7. **Wali Kelas Scoping**: `wali_kelas` can only list/read students and attendance within their `assigned_rombel_id`.
8. **Immutable Audit Trail**: `/activity_logs/{logId}` is append-only (no client `update` or `delete`) and readable only by `admin`.
9. **Backup Protection**: `/backup_history/{backupId}` is strictly `super_admin` only.
10. **Strict Timestamps & Immutable Fields**: `createdAt == request.time`, `createdBy == request.auth.uid` on create; unchanged on update; `updatedAt == request.time` on update.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated read of `/students/1001`**: No auth token -> DENIED.
2. **Unverified admin email spoof**: `email: 'muhsakir844@gmail.com'`, `email_verified: false` -> DENIED.
3. **Self-assigned super_admin on signup**: Non-admin user creates `/user_profiles/{uid}` with `{ role_key: 'super_admin', is_active: true }` -> DENIED.
4. **Shadow field injection**: Valid student payload plus `{ isAdmin: true }` -> DENIED by `keys().hasOnly(...)`.
5. **Cross-rombel student scraping by Wali Kelas**: `wali_kelas` assigned to rombel `1` tries `get` or `list` where `current_rombel_id == 2` -> DENIED.
6. **Blanket student list by pending user**: `role_key: 'pending'` runs `list` on `/students` -> DENIED.
7. **ID Poisoning**: Creating `/students/` with a 200-char ID or ID containing `../` -> DENIED by `isValidId()`.
8. **Resource exhaustion string**: Creating `/students/1002` with `full_name` of 5000 characters -> DENIED by `.size() <= 160`.
9. **Forged timestamp**: Creating `/academic_years/1` with client-provided `createdAt: 2020-01-01` -> DENIED by `createdAt == request.time`.
10. **Log tampering**: `operator` tries `update` or `delete` on `/activity_logs/1` -> DENIED.
11. **Orphaned subcollection document**: Creating `/students/nonexistent/documents/1` -> DENIED by Master Gate `exists(...)`.
12. **Privilege escalation on profile update**: `operator` updates own `/user_profiles/{uid}` with `{ role_key: 'admin_sekolah' }` -> DENIED by `affectedKeys().hasOnly(...)`.
