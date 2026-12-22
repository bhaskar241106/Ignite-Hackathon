import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { AuthenticatedUserContext, EvidenceRecordItem } from '@trinetra/api-client';
import type { QueuedSubmissionSummary } from '../repositories/FieldRepository';
import { FIELD_THEME } from '../theme/tokens';

export function EvidenceScreen({
  evidence,
  pending,
  loading,
  error,
  onRefresh,
}: {
  evidence: EvidenceRecordItem[];
  pending: QueuedSubmissionSummary[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}) {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.rowBetween}>
        <Text style={styles.title}>Field Evidence</Text>
        <Pressable onPress={onRefresh}>
          <Text style={styles.link}>Refresh</Text>
        </Pressable>
      </View>

      <Text style={styles.notice}>
        Supports Photographs, Videos, Audio, Documents & Text Observations. Camera capture & binary upload arrive in P07.
      </Text>

      <Text style={styles.sectionTitle}>Pending Local Submissions ({pending.length})</Text>
      {pending.length === 0 ? (
        <Text style={styles.muted}>No pending local evidence or observations.</Text>
      ) : (
        pending.map((p) => (
          <View key={p.localId} style={styles.card}>
            <Text style={styles.cardTitle}>{p.title}</Text>
            <Text style={styles.muted}>Status: {p.syncState} • {new Date(p.createdAt).toLocaleString()}</Text>
          </View>
        ))
      )}

      <Text style={styles.sectionTitle}>Uploaded Backend Evidence ({evidence.length})</Text>
      {loading && <ActivityIndicator color={FIELD_THEME.primary} />}
      {error && <Text style={styles.errorText}>{error}</Text>}
      {!loading && !error && evidence.length === 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>No uploaded evidence</Text>
          <Text style={styles.muted}>No evidence records exist in Supabase yet.</Text>
        </View>
      )}
      {evidence.map((ev) => (
        <View key={ev.id} style={styles.card}>
          <Text style={styles.cardTitle}>{ev.title}</Text>
          <Text style={styles.muted}>
            Type: {ev.source_type.replace(/_/g, ' ')} • Verification: {ev.verification_status}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

export function ProfileScreen({
  user,
  onSignOut,
}: {
  user: AuthenticatedUserContext;
  onSignOut: () => Promise<void>;
}) {
  const confirmLogout = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out of TRINETRA Field?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: () => void onSignOut() },
    ]);
  };

  return (
    <View style={[styles.container, { padding: 16, gap: 14 }]}>
      <View style={styles.card}>
        <Text style={styles.title}>{user.fullName}</Text>
        {user.email && <Text style={styles.muted}>{user.email}</Text>}
        <Text style={[styles.muted, { color: '#38bdf8', marginTop: 6 }]}>
          Assigned Role: {user.primaryRole}
        </Text>
        <Text style={styles.muted}>
          Permissions and roles are enforced server-side by Supabase RLS and cannot be changed from this device.
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={confirmLogout}
        style={styles.logoutBtn}
      >
        <Text style={styles.logoutText}>Sign Out</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: FIELD_THEME.bg },
  content: { padding: 16, gap: 12 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 17, fontWeight: '700', color: FIELD_THEME.text },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: FIELD_THEME.textMuted, textTransform: 'uppercase', marginTop: 6 },
  notice: { fontSize: 12, color: FIELD_THEME.textMuted, backgroundColor: FIELD_THEME.surface, padding: 10, borderRadius: 8 },
  card: {
    backgroundColor: FIELD_THEME.surface,
    borderColor: FIELD_THEME.border,
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
  },
  cardTitle: { fontSize: 14, fontWeight: '600', color: FIELD_THEME.text },
  muted: { fontSize: 12, color: FIELD_THEME.textMuted, marginTop: 3 },
  link: { fontSize: 14, color: '#38bdf8', fontWeight: '600' },
  errorText: { color: '#fda4af', fontSize: 13 },
  logoutBtn: { backgroundColor: '#4c0519', borderColor: FIELD_THEME.danger, borderWidth: 1, borderRadius: 8, paddingVertical: 14, alignItems: 'center' },
  logoutText: { color: '#fecdd3', fontSize: 15, fontWeight: '700' },
});
