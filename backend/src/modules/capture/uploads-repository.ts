import type { Db } from '../../db/client.ts';

/** 持久化上传归属记录的入参。 */
export interface RecordCaptureUploadInput {
  readonly sourceRef: string;
  readonly userId: string;
  readonly modality: 'image' | 'voice';
  readonly mimeType: string;
  readonly byteLength: number;
  readonly createdAt: string;
}

/** 写入受控上传文件的用户归属记录。 */
export function recordCaptureUpload(db: Db, input: RecordCaptureUploadInput): void {
  db.prepare(
    `INSERT INTO capture_uploads (source_ref, user_id, modality, mime_type, byte_length, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    input.sourceRef,
    input.userId,
    input.modality,
    input.mimeType,
    input.byteLength,
    input.createdAt
  );
}

/** 查询受控 `sourceRef` 所属的 `userId`；未登记返回 `null`。 */
export function findCaptureUploadOwner(db: Db, sourceRef: string): string | null {
  const row = db
    .prepare('SELECT user_id FROM capture_uploads WHERE source_ref = ?')
    .get(sourceRef) as { user_id: string } | undefined;
  return row?.user_id ?? null;
}

/** 判断受控 `sourceRef` 是否归属于指定用户。 */
export function isCaptureUploadOwnedByUser(db: Db, sourceRef: string, userId: string): boolean {
  return findCaptureUploadOwner(db, sourceRef) === userId;
}
