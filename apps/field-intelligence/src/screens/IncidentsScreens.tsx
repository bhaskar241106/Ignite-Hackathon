import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { EvidenceRecordItem, IncidentDetailRecord, IncidentStatusHistoryRecord } from '@trinetra/api-client';
import { FIELD_THEME, SEVERITY_COLORS } from '../theme/tokens';

export function IncidentsScreen({
  incidents,
  loading,
  error,
  onRefresh,
  onSelectIncident,
}: {
  incidents: IncidentDetailRecord[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onSelectIncident: (id: string) => void;
}) {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.rowBetween}>
        <Text style={styles.title}>Incidents ({incidents.length})</Text>
        <Pressable onPress={onRefresh}>
          <Text style={styles.link}>Refresh</Text>
        </Pressable>
      </View>

      {loading && <ActivityIndicator color={FIELD_THEME.primary} />}
      {error && <Text style={styles.errorText}>{error}</Text>}
      {!loading && !error && incidents.length === 0 && (
        <View style={styles.card}>
          <Text style={styles.title}>No Incidents Available</Text>
          <Text style={styles.muted}>No incidents are currently recorded in Supabase.</Text>
        </View>
      )}

      {incidents.map((inc) => (
        <Pressable key={inc.id} onPress={() => onSelectIncident(inc.id)} style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {inc.title}
            </Text>
            <View
              style={[
                styles.badge,
                { backgroundColor: SEVERITY_COLORS[inc.severity] ?? FIELD_THEME.surfaceAlt },
              ]}
            >
              <Text style={styles.badgeText}>{inc.severity.toUpperCase()}</Text>
            </View>
          </View>
          <Text style={styles.muted}>
            ID: {inc.id.slice(0, 8)} • {inc.incident_categories?.display_name ?? 'Uncategorized'}
          </Text>
          <Text style={styles.muted}>
            Status: {inc.current_status.replace(/_/g, ' ')} • Updated{' '}
            {new Date(inc.updated_at).toLocaleString()}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export function IncidentDetailScreen({
  incident,
  history,
  evidence,
  loading,
  onBack,
}: {
  incident: IncidentDetailRecord | null;
  history: IncidentStatusHistoryRecord[];
  evidence: EvidenceRecordItem[];
  loading: boolean;
  onBack: () => void;
}) {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Pressable onPress={onBack}>
        <Text style={styles.link}>← Back to Incidents</Text>
      </Pressable>

      {loading && <ActivityIndicator color={FIELD_THEME.primary} />}
      {!loading && incident && (
        <View style={styles.card}>
          <Text style={styles.title}>{incident.title}</Text>
          <Text style={styles.muted}>ID: {incident.id}</Text>
          <Text style={styles.body}>{incident.description}</Text>
          <Text style={styles.muted}>
            Status: {incident.current_status} • Verification: {incident.verification_status}
          </Text>
          <Text style={styles.muted}>
            Coordinates:{' '}
            {incident.location?.coordinates
              ? `${incident.location.coordinates[1]}, ${incident.location.coordinates[0]}`
              : 'Unavailable'}
          </Text>
          <Text style={styles.muted}>
            Event: {incident.disaster_events?.title ?? 'Unlinked'}
          </Text>

          <Text style={[styles.title, { marginTop: 12, fontSize: 15 }]}>
            Evidence ({evidence.length})
          </Text>
          {evidence.length === 0 ? (
            <Text style={styles.muted}>No evidence attached yet.</Text>
          ) : (
            evidence.map((ev) => (
              <Text key={ev.id} style={styles.muted}>
                • {ev.title} ({ev.verification_status})
              </Text>
            ))
          )}

          <Text style={[styles.title, { marginTop: 12, fontSize: 15 }]}>
            Timeline ({history.length})
          </Text>
          {history.length === 0 ? (
            <Text style={styles.muted}>No status transitions recorded.</Text>
          ) : (
            history.map((h) => (
              <Text key={h.id} style={styles.muted}>
                • {h.previous_status ?? 'initial'} → {h.new_status} ({new Date(h.created_at).toLocaleString()})
              </Text>
            ))
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: FIELD_THEME.bg },
  content: { padding: 16, gap: 12 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { fontSize: 17, fontWeight: '700', color: FIELD_THEME.text },
  cardTitle: { flex: 1, fontSize: 15, fontWeight: '700', color: FIELD_THEME.text },
  body: { fontSize: 14, color: FIELD_THEME.text, marginVertical: 8 },
  muted: { fontSize: 12, color: FIELD_THEME.textMuted, marginTop: 3 },
  link: { fontSize: 14, color: '#38bdf8', fontWeight: '600' },
  card: {
    backgroundColor: FIELD_THEME.surface,
    borderColor: FIELD_THEME.border,
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
  },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  errorText: { color: '#fda4af', fontSize: 13 },
});
