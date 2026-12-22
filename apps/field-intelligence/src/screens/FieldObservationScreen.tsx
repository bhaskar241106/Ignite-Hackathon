import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  OBSERVATION_CATEGORIES,
  validateFieldObservationDraft,
  type ObservationCategory,
} from '@trinetra/validation';
import type { LocalFieldObservation } from '../repositories/FieldRepository';
import { FIELD_THEME } from '../theme/tokens';

export interface FieldObservationScreenProps {
  officerId: string;
  onSaveObservation: (draft: {
    category: ObservationCategory;
    description: string;
    recordedAt: string;
  }) => Promise<LocalFieldObservation>;
  onBack: () => void;
}

export function FieldObservationScreen({
  officerId,
  onSaveObservation,
  onBack,
}: FieldObservationScreenProps) {
  const [category, setCategory] = useState<ObservationCategory>('floodwater_presence');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saved, setSaved] = useState<LocalFieldObservation | null>(null);

  const handleSave = async () => {
    const recordedAt = new Date().toISOString();
    const check = validateFieldObservationDraft({ category, description, recordedAt });
    setErrors(check.errors);
    if (!check.valid) return;

    setSubmitError(null);
    try {
      const obs = await onSaveObservation({ category, description: description.trim(), recordedAt });
      setSaved(obs);
      setDescription('');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to save observation');
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Pressable onPress={onBack} style={styles.backBtn}>
        <Text style={styles.backText}>← Back to Dashboard</Text>
      </Pressable>

      <Text style={styles.title}>Record Field Observation</Text>
      <Text style={styles.notice}>
        Observations are logged as officer-reported ground conditions, separate from verified structural damage assessments.
      </Text>

      <Text style={styles.label}>Observation Category</Text>
      <View style={styles.chipWrap}>
        {OBSERVATION_CATEGORIES.map((cat) => (
          <Pressable
            key={cat}
            onPress={() => setCategory(cat)}
            style={[styles.chip, category === cat && styles.chipActive]}
          >
            <Text style={styles.chipText}>{cat.replace(/_/g, ' ')}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Observation Description *</Text>
      <TextInput
        accessibilityLabel="Observation Description"
        value={description}
        onChangeText={setDescription}
        multiline
        numberOfLines={4}
        placeholder="Describe water depth, road access, or relief needs..."
        placeholderTextColor={FIELD_THEME.textMuted}
        style={[styles.input, { minHeight: 100, textAlignVertical: 'top' }]}
      />
      {errors.description && <Text style={styles.errorText}>{errors.description}</Text>}

      <Text style={styles.meta}>Officer ID: {officerId.slice(0, 8)} • Verification: officer_reported</Text>

      <Pressable onPress={() => void handleSave()} style={styles.submitBtn}>
        <Text style={styles.submitText}>Save Field Observation</Text>
      </Pressable>

      {submitError && <Text style={styles.errorText}>{submitError}</Text>}
      {saved && (
        <View style={styles.savedBox}>
          <Text style={styles.savedText}>
            Observation recorded ({saved.syncState}, ID: {saved.id.slice(0, 8)}).
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: FIELD_THEME.bg },
  content: { padding: 16, gap: 12 },
  backBtn: { paddingVertical: 6 },
  backText: { color: '#38bdf8', fontSize: 14, fontWeight: '600' },
  title: { fontSize: 18, fontWeight: '700', color: FIELD_THEME.text },
  notice: { fontSize: 12, color: FIELD_THEME.textMuted, backgroundColor: FIELD_THEME.surface, padding: 10, borderRadius: 8 },
  label: { fontSize: 13, fontWeight: '600', color: FIELD_THEME.text },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    backgroundColor: FIELD_THEME.surface,
    borderColor: FIELD_THEME.border,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  chipActive: { backgroundColor: FIELD_THEME.primary, borderColor: '#38bdf8' },
  chipText: { color: FIELD_THEME.text, fontSize: 12, textTransform: 'capitalize' },
  input: {
    backgroundColor: FIELD_THEME.surface,
    borderColor: FIELD_THEME.border,
    borderWidth: 1,
    borderRadius: 8,
    color: FIELD_THEME.text,
    fontSize: 15,
    padding: 12,
  },
  meta: { fontSize: 11, color: FIELD_THEME.textMuted },
  errorText: { color: '#fda4af', fontSize: 12 },
  submitBtn: { backgroundColor: FIELD_THEME.primary, borderRadius: 8, paddingVertical: 14, alignItems: 'center' },
  submitText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  savedBox: { backgroundColor: '#052e16', borderColor: FIELD_THEME.success, borderWidth: 1, borderRadius: 8, padding: 12 },
  savedText: { color: '#bbf7d0', fontSize: 13 },
});
