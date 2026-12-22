-- TRINETRA P12 Migration 0015: AI Disaster Response Copilot
-- Stores conversation history, tool invocations, source citations, and feedback
-- strictly referencing existing incident/evidence/assessment/satellite records.

SET search_path TO public, extensions;

CREATE TABLE IF NOT EXISTS public.copilot_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  context_incident_id UUID REFERENCES public.incidents(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_copilot_conv_user
  ON public.copilot_conversations(user_id, updated_at DESC);

CREATE TRIGGER trg_copilot_conversations_updated_at
  BEFORE UPDATE ON public.copilot_conversations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.copilot_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.copilot_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  intent TEXT,
  provider_status TEXT CHECK (
    provider_status IN (
      'live_llm',
      'deterministic_fallback',
      'provider_unavailable',
      'clarification_needed',
      'blocked'
    ) OR provider_status IS NULL
  ),
  model_used TEXT,
  safety_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_copilot_msg_conv
  ON public.copilot_messages(conversation_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.copilot_tool_invocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID NOT NULL REFERENCES public.copilot_messages(id) ON DELETE CASCADE,
  tool_name TEXT NOT NULL,
  input_params JSONB NOT NULL DEFAULT '{}'::jsonb,
  execution_status TEXT NOT NULL CHECK (execution_status IN ('success', 'empty', 'error', 'denied')),
  record_count INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_copilot_tools_msg
  ON public.copilot_tool_invocations(message_id);

CREATE TABLE IF NOT EXISTS public.copilot_response_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID NOT NULL REFERENCES public.copilot_messages(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL CHECK (
    source_type IN (
      'incident',
      'evidence',
      'assessment',
      'satellite_product',
      'external_dataset',
      'geospatial'
    )
  ),
  source_id UUID NOT NULL,
  source_label TEXT NOT NULL,
  observed_at TIMESTAMPTZ,
  citation_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_copilot_sources_msg
  ON public.copilot_response_sources(message_id);

CREATE TABLE IF NOT EXISTS public.copilot_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID NOT NULL REFERENCES public.copilot_messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rating TEXT NOT NULL CHECK (rating IN ('helpful', 'inaccurate', 'missing_context')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Strict Row Level Security (Conversation isolation per owner)
ALTER TABLE public.copilot_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.copilot_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.copilot_tool_invocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.copilot_response_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.copilot_feedback ENABLE ROW LEVEL SECURITY;

CREATE POLICY "copilot_conv_owner_all"
  ON public.copilot_conversations FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "copilot_msg_owner_all"
  ON public.copilot_messages FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.copilot_conversations c
      WHERE c.id = conversation_id AND c.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.copilot_conversations c
      WHERE c.id = conversation_id AND c.user_id = auth.uid()
    )
  );

CREATE POLICY "copilot_tools_owner_all"
  ON public.copilot_tool_invocations FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.copilot_messages m
      JOIN public.copilot_conversations c ON c.id = m.conversation_id
      WHERE m.id = message_id AND c.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.copilot_messages m
      JOIN public.copilot_conversations c ON c.id = m.conversation_id
      WHERE m.id = message_id AND c.user_id = auth.uid()
    )
  );

CREATE POLICY "copilot_sources_owner_all"
  ON public.copilot_response_sources FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.copilot_messages m
      JOIN public.copilot_conversations c ON c.id = m.conversation_id
      WHERE m.id = message_id AND c.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.copilot_messages m
      JOIN public.copilot_conversations c ON c.id = m.conversation_id
      WHERE m.id = message_id AND c.user_id = auth.uid()
    )
  );

CREATE POLICY "copilot_feedback_owner_all"
  ON public.copilot_feedback FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.copilot_messages m
      JOIN public.copilot_conversations c ON c.id = m.conversation_id
      WHERE m.id = message_id AND c.user_id = auth.uid()
    )
  );
