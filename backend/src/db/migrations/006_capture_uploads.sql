-- M1 受控上传文件归属表：将 sourceRef 绑定至上传用户，防止跨用户抽取或挂账读取他人小票。
CREATE TABLE IF NOT EXISTS capture_uploads (
  source_ref  TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  modality    TEXT NOT NULL CHECK (modality IN ('image', 'voice')),
  mime_type   TEXT NOT NULL,
  byte_length INTEGER NOT NULL CHECK (byte_length > 0),
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_capture_uploads_user
  ON capture_uploads(user_id, created_at DESC);

-- 兼容从 v4 升级的既有数据库：按最早写入账单回填历史受控上传文件的归属。
INSERT OR IGNORE INTO capture_uploads (source_ref, user_id, modality, mime_type, byte_length, created_at)
SELECT
  t.source_ref,
  t.user_id,
  CASE WHEN t.source_modality = 'voice' THEN 'voice' ELSE 'image' END,
  CASE
    WHEN t.source_ref LIKE '%.png'  THEN 'image/png'
    WHEN t.source_ref LIKE '%.webp' THEN 'image/webp'
    WHEN t.source_ref LIKE '%.webm' THEN 'audio/webm'
    WHEN t.source_ref LIKE '%.wav'  THEN 'audio/wav'
    WHEN t.source_ref LIKE '%.mp3'  THEN 'audio/mpeg'
    WHEN t.source_ref LIKE '%.m4a'  THEN 'audio/mp4'
    WHEN t.source_ref LIKE '%.ogg'  THEN 'audio/ogg'
    ELSE 'image/jpeg'
  END,
  1,
  t.created_at
FROM transactions t
WHERE t.source_ref IS NOT NULL
  AND t.source_ref LIKE 'uploads/%'
  AND t.source_modality IN ('image', 'voice')
ORDER BY t.created_at ASC, t.id ASC;
