-- TRINETRA P13 Migration 0016: Native Android Emergency Communication & Multi-Hop Sync
-- Stores transport-independent message envelopes, delivery events, relay history,
-- registered officer devices, and recipient acknowledgements with strict RLS.

SET search_path TO public, extensions;

CREATE TABLE IF NOT EXISTS public.communication_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  device_identifier TEXT NOT NULL UNIQUE,
  device_model TEXT,
  android_version TEXT,
  supports_wifi_direct BOOLEAN NOT NULL DEFAULT FALSE,
  supports_sms BOOLEAN NOT NULL DEFAULT FALSE,
  public_key_fingerprint TEXT,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_communication_devices_updated_at
  BEFORE UPDATE ON public.communication_devices
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.communication_messages (
  id UUID PRIMARY KEY,
  schema_version INTEGER NOT NULL DEFAULT 1,
  incident_id UUID REFERENCES public.incidents(id) ON DELETE SET NULL,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  sender_device_id TEXT NOT NULL,
  recipient_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  recipient_group TEXT,
  message_type TEXT NOT NULL CHECK (
    message_type IN (
      'text',
      'incident_update',
      'field_observation_ref',
      'location_ref',
      'emergency_coordination',
      'delivery_ack'
    )
  ),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (
    priority IN ('critical', 'high', 'normal', 'low')
  ),
  payload TEXT NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  hmac_signature TEXT,
  origin_device_id TEXT NOT NULL,
  last_relay_device_id TEXT,
  hop_count INTEGER NOT NULL DEFAULT 0 CHECK (hop_count >= 0),
  maximum_hop_count INTEGER NOT NULL DEFAULT 5 CHECK (maximum_hop_count >= 1 AND maximum_hop_count <= 20),
  route_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  transport_channel TEXT NOT NULL CHECK (
    transport_channel IN ('internet', 'sms', 'local_wifi', 'wifi_direct', 'multi_hop')
  ),
  delivery_status TEXT NOT NULL DEFAULT 'synced' CHECK (
    delivery_status IN (
      'created',
      'queued',
      'sending',
      'sent',
      'received',
      'acknowledged',
      'forwarded',
      'synced',
      'failed',
      'expired',
      'delivery_unknown'
    )
  ),
  created_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comm_msg_sender ON public.communication_messages(sender_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comm_msg_recipient ON public.communication_messages(recipient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comm_msg_incident ON public.communication_messages(incident_id);

CREATE TABLE IF NOT EXISTS public.communication_delivery_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID NOT NULL REFERENCES public.communication_messages(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  transport_channel TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'queued',
      'submitted_to_transport',
      'delivered_report',
      'received',
      'acknowledged',
      'forwarded',
      'synced',
      'failed',
      'expired'
    )
  ),
  details TEXT,
  event_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comm_deliv_msg ON public.communication_delivery_events(message_id, event_at DESC);

CREATE TABLE IF NOT EXISTS public.communication_relay_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID NOT NULL REFERENCES public.communication_messages(id) ON DELETE CASCADE,
  relay_device_id TEXT NOT NULL,
  hop_number INTEGER NOT NULL CHECK (hop_number >= 1),
  relayed_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comm_relay_msg ON public.communication_relay_events(message_id, hop_number ASC);

CREATE TABLE IF NOT EXISTS public.communication_acknowledgements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID NOT NULL REFERENCES public.communication_messages(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  recipient_device_id TEXT NOT NULL,
  acknowledged_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (message_id, recipient_id)
);

-- RLS Policies
ALTER TABLE public.communication_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.communication_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.communication_delivery_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.communication_relay_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.communication_acknowledgements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "comm_devices_owner_all"
  ON public.communication_devices FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.has_any_role(ARRAY['state_admin', 'command_operator']))
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "comm_msg_select_auth"
  ON public.communication_messages FOR SELECT TO authenticated
  USING (
    sender_id = auth.uid()
    OR recipient_id = auth.uid()
    OR recipient_group IS NOT NULL
    OR public.has_any_role(ARRAY['state_admin', 'command_operator'])
  );

CREATE POLICY "comm_msg_insert_sender"
  ON public.communication_messages FOR INSERT TO authenticated
  WITH CHECK (sender_id = auth.uid());

CREATE POLICY "comm_msg_update_ack"
  ON public.communication_messages FOR UPDATE TO authenticated
  USING (
    sender_id = auth.uid()
    OR recipient_id = auth.uid()
    OR public.has_any_role(ARRAY['state_admin', 'command_operator'])
  )
  WITH CHECK (
    sender_id = auth.uid()
    OR recipient_id = auth.uid()
    OR public.has_any_role(ARRAY['state_admin', 'command_operator'])
  );

CREATE POLICY "comm_deliv_select_auth"
  ON public.communication_delivery_events FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.communication_messages m
      WHERE m.id = message_id
        AND (m.sender_id = auth.uid() OR m.recipient_id = auth.uid() OR m.recipient_group IS NOT NULL OR public.has_any_role(ARRAY['state_admin', 'command_operator']))
    )
  );

CREATE POLICY "comm_deliv_insert_auth"
  ON public.communication_delivery_events FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.communication_messages m
      WHERE m.id = message_id
        AND (m.sender_id = auth.uid() OR m.recipient_id = auth.uid() OR public.has_any_role(ARRAY['state_admin', 'command_operator']))
    )
  );

CREATE POLICY "comm_relay_select_auth"
  ON public.communication_relay_events FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.communication_messages m
      WHERE m.id = message_id
        AND (m.sender_id = auth.uid() OR m.recipient_id = auth.uid() OR m.recipient_group IS NOT NULL OR public.has_any_role(ARRAY['state_admin', 'command_operator']))
    )
  );

CREATE POLICY "comm_relay_insert_auth"
  ON public.communication_relay_events FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.communication_messages m
      WHERE m.id = message_id
        AND (m.sender_id = auth.uid() OR m.recipient_id = auth.uid() OR public.has_any_role(ARRAY['state_admin', 'command_operator']))
    )
  );

CREATE POLICY "comm_ack_select_auth"
  ON public.communication_acknowledgements FOR SELECT TO authenticated
  USING (TRUE);

CREATE POLICY "comm_ack_insert_recipient"
  ON public.communication_acknowledgements FOR INSERT TO authenticated
  WITH CHECK (recipient_id = auth.uid());
