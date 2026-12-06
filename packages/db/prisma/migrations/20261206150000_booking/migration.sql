-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "cancel_reason" TEXT,
ADD COLUMN     "comment" TEXT;

-- Длина свободных текстов ограничена и в базе
ALTER TABLE "orders"
  ADD CONSTRAINT "orders_comment_len" CHECK ("comment" IS NULL OR char_length("comment") <= 1000),
  ADD CONSTRAINT "orders_cancel_reason_len" CHECK ("cancel_reason" IS NULL OR char_length("cancel_reason") <= 500);

ALTER TABLE "chat_messages"
  ADD CONSTRAINT "chat_messages_text_len" CHECK (char_length("text") BETWEEN 1 AND 2000);
