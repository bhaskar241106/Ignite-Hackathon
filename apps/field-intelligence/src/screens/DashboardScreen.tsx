import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { AuthenticatedUserContext, IncidentDetailRecord } from '@trinetra/api-client';
import type { QueuedSubmissionSummary } from '../repositories/FieldRepository';
import { FIELD_THEME, SEVERITY_COLORS } from '../theme/tokens';

export interface DashboardScreenProps {
  user: AuthenticatedUserContext;
  incidents: IncidentDetailRecord[];
  pending: QueuedSubmissionSummary[];
  loading: boolean;
  error: string | null;
  connectivityLabel: string;
  canReport: boolean;
  onRefresh: () => void;
  onQuickReport: () => void;
  onOpenObservation: () => void;
  onOpenIncident: (incidentId: string) => void;
}

export function DashboardScreen({
  user,
  incidents,
  pending,
  loading,
  error,
  connectivityLabel,
  canReport,
  onRefresh,
  onQuickReport,
  onOpenObservation,
  onOpenIncident,
}: DashboardScreenProps) {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.headerCard}>
        <View style={styles.rowBetween}>
          <View>
            <Text style={styles.officerName}>{user.fullName}</Text>
            <Text style={styles.roleText}>Role: {user.primaryRole.replace(/_/g, ' ').toUpperCase()}</Text>
          </View>
          <View style={styles.connPill}>
            <Text style={styles.connText}>{connectivityLabel}</Text>
          </View>
        </View>

        <View style={styles.actionsRow}>
          {canReport && (
            <Pressable
              accessibilityRole="button"
              onPress={onQuickReport}
              style={[styles.actionBtn, styles.primaryBtn]}
            >
              <Text style={styles.actionBtnText}>+ Report Incident</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            onPress={onOpenObservation}
            style={[styles.actionBtn, styles.secondaryBtn]}
          >
            <Text style={styles.actionBtnText}>Record Observation</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Accessible Incidents</Text>
          <Text style={styles.statValue}>{incidents.length}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Pending Local Queue</Text>
          <Text style={styles.statValue}>{pending.length}</Text>
        </View>
      </View>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Recent Field Incidents</Text>
        <Pressable onPress={onRefresh}>
          <Text style={styles.linkText}>Refresh</Text>
        </Pressable>
      </View>

      {loading && <ActivityIndicator color={FIELD_THEME.primary} style={{ marginVertical: 16 }} />}

      {error && (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      {!loading && !error && incidents.length === 0 && (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>No assigned or recent incidents</Text>
          <Text style={styles.emptySub}>
            Incidents reported in your jurisdiction will appear here once recorded in Supabase.
          </Text>
        </View>
      )}

      {!loading &&
        !error &&
        incidents.slice(0, 5).map((inc) => (
          <Pressable
            key={inc.id}
            onPress={() => onOpenIncident(inc.id)}
            style={styles.incidentCard}
          >
            <View style={styles.rowBetween}>
              <Text style={styles.incidentTitle} numberOfLines={1}>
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
            <Text style={styles.incidentMeta}>
              {inc.current_status.replace(/_/g, ' ')} • {new Date(inc.reported_at).toLocaleString()}
            </Text>
          </Pressable>
        ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: FIELD_THEME.bg },
  content: { padding: 16, gap: 14 },
  headerCard: {
    backgroundColor: FIELD_THEME.surface,
    borderColor: FIELD_THEME.border,
    borderWidth: 1,
    borderRadius: 10,
    padding: 16,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  officerName: { fontSize: 18, fontWeight: '700', color: FIELD_THEME.text },
  roleText: { fontSize: 12, color: '#38bdf8', marginTop: 2, fontWeight: '600' },
  connPill: {
    backgroundColor: FIELD_THEME.surfaceAlt,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  connText: { color: FIELD_THEME.text, fontSize: 11, fontWeight: '600' },
  actionsRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  actionBtn: { flex: 1, paddingVertical: 14, borderRadius: 8, alignItems: 'center' },
  primaryBtn: { backgroundColor: FIELD_THEME.primary },
  secondaryBtn: { backgroundColor: FIELD_THEME.surfaceAlt, borderWidth: 1, borderColor: FIELD_THEME.border },
  actionBtnText: { color: FIELD_THEME.primaryText, fontSize: 14, fontWeight: '700' },
  statsRow: { flexDirection: 'row', gap: 12 },
  statCard: {
    flex: 1,
    backgroundColor: FIELD_THEME.surface,
    borderColor: FIELD_THEME.border,
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
  },
  statLabel: { fontSize: 12, color: FIELD_THEME.textMuted },
  statValue: { fontSize: 22, fontWeight: '700', color: FIELD_THEME.text, marginTop: 4 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: FIELD_THEME.text, textTransform: 'uppercase' },
  linkText: { fontSize: 13, color: '#38bdf8', fontWeight: '600' },
  errorBox: { backgroundColor: '#4c0519', borderColor: FIELD_THEME.danger, borderWidth: 1, borderRadius: 8, padding: 12 },
  errorText: { color: '#fecdd3', fontSize: 13 },
  emptyBox: {
    backgroundColor: FIELD_THEME.surface,
    borderColor: FIELD_THEME.border,
    borderWidth: 1,
    borderRadius: 10,
    padding: 16,
  },
  emptyTitle: { fontSize: 14, fontWeight: '700', color: FIELD_THEME.text },
  emptySub: { fontSize: 12, color: FIELD_THEME.textMuted, marginTop: 4 },
  incidentCard: {
    backgroundColor: FIELD_THEME.surface,
    borderColor: FIELD_THEME.border,
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
  },
  incidentTitle: { flex: 1, fontSize: 15, fontWeight: '600', color: FIELD_THEME.text },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeText: { color: '#ffffff', fontSize: 10, fontWeight: '700' },
  incidentMeta: { fontSize: 12, color: FIELD_THEME.textMuted, marginTop: 6 },
});
