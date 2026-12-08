-- فهارس للاستعلامات الفعلية في الكود (أُضيفت بعد مراجعة كل استدعاءات supabase.from)
-- 1) audio_segmentation_results: يُقرأ بـ .eq("session_id", sessionId).single() بدون فهرس حتى الآن
CREATE INDEX IF NOT EXISTS idx_audio_results_session
  ON public.audio_segmentation_results(session_id);

-- 2) support_messages: الدردشة تقرأ .eq("conversation_id").order("created_at")
--    الفهرس المركّب يخدم الشرط والترتيب معاً بدل فرز النتائج
CREATE INDEX IF NOT EXISTS idx_support_msgs_conv_created
  ON public.support_messages(conversation_id, created_at);

-- ملاحظة: جدول store يُقرأ دائماً بالمفتاح (eq/like بادئي) والـ PRIMARY KEY يكفيه،
-- و ayah_coordinates مفتاحه page_src نفسه، و upload_records كتابة فقط — لا تحتاج فهارس إضافية.
