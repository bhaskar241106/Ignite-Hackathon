import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { AdminHierarchyLookup, IncidentCategoryRecord } from '@trinetra/api-client';
import { validateIncidentDraft, type IncidentDraftInput } from '@trinetra/validation';
import { acquireDeviceLocation, type GpsReading } from '../services/locationService';
import {
  capturePhotoFromCamera,
  pickAudioAttachment,
  pickMediaFromGallery,
  type CapturedMediaAttachment,
} from '../services/mediaService';
import type { IncidentSubmissionMetadata } from '../repositories/FieldRepository';
import { FIELD_THEME } from '../theme/tokens';

export interface ReportIncidentScreenProps {
  categories: IncidentCategoryRecord[];
  canReport: boolean;
  reporterName: string;
  onLookupAdmin?: (lon: number, lat: number) => Promise<AdminHierarchyLookup | null>;
  onSubmitDraft: (
    draft: IncidentDraftInput,
    clientUuid: string,
    meta?: IncidentSubmissionMetadata,
  ) => Promise<void>;
  onUploadAttachment?: (
    incidentId: string,
    attachment: CapturedMediaAttachment,
    location?: { latitude: number; longitude: number } | null,
  ) => Promise<void>;
  onOpenCreatedIncident?: (incidentId: string) => void;
}

const SEVERITIES: Array<IncidentDraftInput['severity']> = ['low', 'moderate', 'high', 'critical'];

export function ReportIncidentScreen({
  categories,
  canReport,
  reporterName,
  onLookupAdmin,
  onSubmitDraft,
  onUploadAttachment,
  onOpenCreatedIncident,
}: ReportIncidentScreenProps) {
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState<IncidentDraftInput['severity']>('moderate');
  const [observedAt, setObservedAt] = useState(() => new Date().toISOString());
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [population, setPopulation] = useState('');

  // P07 GPS state
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsReading, setGpsReading] = useState<GpsReading | null>(null);
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [adminLookup, setAdminLookup] = useState<AdminHierarchyLookup | null>(null);

  // P07 Camera & Media state
  const [attachments, setAttachments] = useState<CapturedMediaAttachment[]>([]);
  const [mediaMessage, setMediaMessage] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<CapturedMediaAttachment | null>(null);

  // Submission & partial-failure retry state
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [reviewing, setReviewing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [incidentCreated, setIncidentCreated] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [draftUuid, setDraftUuid] = useState(
    () =>
      globalThis.crypto?.randomUUID?.() ??
      `00000000-0000-4000-8000-${Date.now().toString().slice(-12)}`,
  );

  if (!canReport) {
    return (
      <View style={styles.container}>
        <View style={styles.card}>
          <Text style={styles.title}>Reporting Restricted</Text>
          <Text style={styles.muted}>
            Your current role does not permit submitting new incidents. Contact a State Administrator.
          </Text>
        </View>
      </View>
    );
  }

  const handleAcquireGps = async () => {
    setGpsLoading(true);
    setGpsMessage(null);
    const res = await acquireDeviceLocation();
    setGpsMessage(res.message);
    if (res.reading) {
      setGpsReading(res.reading);
      setLatitude(String(res.reading.latitude));
      setLongitude(String(res.reading.longitude));
      if (onLookupAdmin) {
        const lookup = await onLookupAdmin(res.reading.longitude, res.reading.latitude);
        setAdminLookup(lookup);
      }
    }
    setGpsLoading(false);
  };

  const handleCapturePhoto = async () => {
    setMediaMessage(null);
    const res = await capturePhotoFromCamera();
    if (res.status === 'captured' && res.attachment) {
      setPreviewPhoto(res.attachment);
    } else if (res.message) {
      setMediaMessage(res.message);
    }
  };

  const handleConfirmPreview = () => {
    if (!previewPhoto) return;
    setAttachments((prev) => [...prev, previewPhoto]);
    setPreviewPhoto(null);
  };

  const handlePickGallery = async () => {
    setMediaMessage(null);
    const res = await pickMediaFromGallery();
    if (res.status === 'selected' && res.attachments) {
      setAttachments((prev) => [...prev, ...res.attachments!]);
    } else if (res.message) {
      setMediaMessage(res.message);
    }
  };

  const handlePickAudio = async () => {
    setMediaMessage(null);
    const res = await pickAudioAttachment();
    if (res.status === 'selected' && res.attachment) {
      setAttachments((prev) => [...prev, res.attachment!]);
    } else if (res.message) {
      setMediaMessage(res.message);
    }
  };

  const currentDraft: IncidentDraftInput = {
    title,
    categoryId,
    description,
    severity,
    observedAt,
    latitude,
    longitude,
    estimatedAffectedPopulation: population,
  };

  const handleProceedToReview = () => {
    const res = validateIncidentDraft(currentDraft);
    setErrors(res.errors);
    if (res.valid) {
      setSubmitError(null);
      setReviewing(true);
    }
  };

  const uploadPendingAttachments = async (incId: string) => {
    if (!onUploadAttachment) return true;
    const loc =
      latitude && longitude ? { latitude: Number(latitude), longitude: Number(longitude) } : null;

    let allOk = true;
    const nextList = [...attachments];
    for (let i = 0; i < nextList.length; i++) {
      const att = nextList[i]!;
      if (att.uploadState === 'uploaded') continue;
      nextList[i] = { ...att, uploadState: 'uploading', uploadError: undefined };
      setAttachments([...nextList]);
      try {
        await onUploadAttachment(incId, att, loc);
        nextList[i] = { ...att, uploadState: 'uploaded', uploadError: undefined };
      } catch (err) {
        allOk = false;
        nextList[i] = {
          ...att,
          uploadState: 'failed',
          uploadError: err instanceof Error ? err.message : 'Upload failed',
        };
      }
      setAttachments([...nextList]);
    }
    return allOk;
  };

  const handleConfirmSubmit = async () => {
    if (submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      if (!incidentCreated) {
        await onSubmitDraft(currentDraft, draftUuid, {
          districtId: adminLookup?.district_id ?? null,
          mandalId: adminLookup?.mandal_id ?? null,
          villageId: adminLookup?.village_id ?? null,
          accuracyMeters: gpsReading?.accuracyMeters ?? null,
          locationAcquiredAt: gpsReading?.acquiredAt ?? null,
        });
        setIncidentCreated(true);
      }
      const mediaOk = await uploadPendingAttachments(draftUuid);
      if (!mediaOk) {
        setSubmitError(
          'Incident was created, but one or more media uploads failed. Retry failed uploads without recreating the incident.',
        );
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartNew = () => {
    setIncidentCreated(false);
    setReviewing(false);
    setTitle('');
    setDescription('');
    setLatitude('');
    setLongitude('');
    setPopulation('');
    setAttachments([]);
    setGpsReading(null);
    setAdminLookup(null);
    setSubmitError(null);
    setDraftUuid(
      globalThis.crypto?.randomUUID?.() ??
        `00000000-0000-4000-8000-${Date.now().toString().slice(-12)}`,
    );
  };

  if (previewPhoto) {
    return (
      <View style={[styles.container, { padding: 16 }]}>
        <View style={styles.card}>
          <Text style={styles.title}>Preview Captured Photograph</Text>
          <Image source={{ uri: previewPhoto.uri }} style={styles.previewImg} />
          <Text style={styles.muted}>
            {previewPhoto.fileName} • {previewPhoto.mimeType} •{' '}
            {Math.round(previewPhoto.byteSize / 1024)} KB
          </Text>
          <View style={styles.row}>
            <Pressable
              onPress={() => {
                setPreviewPhoto(null);
                void handleCapturePhoto();
              }}
              style={[styles.btn, styles.secondaryBtn]}
            >
              <Text style={styles.btnText}>Retake</Text>
            </Pressable>
            <Pressable onPress={handleConfirmPreview} style={[styles.btn, styles.primaryBtn]}>
              <Text style={styles.btnText}>Confirm Photo</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  if (reviewing) {
    const catName = categories.find((c) => c.id === categoryId)?.display_name ?? categoryId;
    const allMediaUploaded = attachments.every((a) => a.uploadState === 'uploaded');

    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.title}>
            {incidentCreated ? 'Submission Result' : 'Review Incident Before Submission'}
          </Text>
          <Text style={styles.muted}>Incident UUID: {draftUuid}</Text>

          <View style={styles.reviewRow}>
            <Text style={styles.label}>Title & Category</Text>
            <Text style={styles.value}>
              {title} ({catName} • {severity.toUpperCase()})
            </Text>
          </View>
          <View style={styles.reviewRow}>
            <Text style={styles.label}>Coordinates & Accuracy</Text>
            <Text style={styles.value}>
              {latitude && longitude ? `${latitude}, ${longitude}` : 'Not provided'}
              {gpsReading?.accuracyMeters != null ? ` (±${gpsReading.accuracyMeters} m)` : ''}
            </Text>
            {adminLookup?.in_andhra_pradesh && (
              <Text style={styles.muted}>
                Resolved: {adminLookup.district_name ?? ''} / {adminLookup.mandal_name ?? ''}
              </Text>
            )}
          </View>
          <View style={styles.reviewRow}>
            <Text style={styles.label}>Reporter</Text>
            <Text style={styles.value}>{reporterName}</Text>
          </View>
          <View style={styles.reviewRow}>
            <Text style={styles.label}>Attached Evidence ({attachments.length})</Text>
            {attachments.map((att) => (
              <Text key={att.evidenceId} style={styles.muted}>
                • {att.fileName} [{att.uploadState.toUpperCase()}]
                {att.uploadError ? ` — ${att.uploadError}` : ''}
              </Text>
            ))}
          </View>

          {incidentCreated && allMediaUploaded && (
            <View style={styles.successBox}>
              <Text style={styles.successText}>
                Incident and all evidence successfully submitted to TRINETRA.
              </Text>
              <View style={[styles.row, { marginTop: 10 }]}>
                {onOpenCreatedIncident && (
                  <Pressable
                    onPress={() => onOpenCreatedIncident(draftUuid)}
                    style={[styles.btn, styles.primaryBtn]}
                  >
                    <Text style={styles.btnText}>Open Incident</Text>
                  </Pressable>
                )}
                <Pressable onPress={handleStartNew} style={[styles.btn, styles.secondaryBtn]}>
                  <Text style={styles.btnText}>New Report</Text>
                </Pressable>
              </View>
            </View>
          )}

          {submitError && <Text style={styles.errorText}>{submitError}</Text>}

          {(!incidentCreated || !allMediaUploaded) && (
            <View style={styles.row}>
              {!incidentCreated && (
                <Pressable
                  disabled={submitting}
                  onPress={() => setReviewing(false)}
                  style={[styles.btn, styles.secondaryBtn]}
                >
                  <Text style={styles.btnText}>Edit</Text>
                </Pressable>
              )}
              <Pressable
                disabled={submitting}
                onPress={() => void handleConfirmSubmit()}
                style={[styles.btn, styles.primaryBtn]}
              >
                {submitting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.btnText}>
                    {incidentCreated ? 'Retry Failed Uploads' : 'Confirm & Submit'}
                  </Text>
                )}
              </Pressable>
            </View>
          )}
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.label}>Incident Title *</Text>
      <TextInput
        accessibilityLabel="Incident Title"
        value={title}
        onChangeText={setTitle}
        placeholder="e.g., Godavari embankment breach near..."
        placeholderTextColor={FIELD_THEME.textMuted}
        style={styles.input}
      />
      {errors.title && <Text style={styles.errorText}>{errors.title}</Text>}

      <Text style={styles.label}>Disaster Category *</Text>
      <View style={styles.chipWrap}>
        {categories.map((cat) => (
          <Pressable
            key={cat.id}
            onPress={() => setCategoryId(cat.id)}
            style={[styles.chip, categoryId === cat.id && styles.chipActive]}
          >
            <Text style={styles.chipText}>{cat.display_name}</Text>
          </Pressable>
        ))}
      </View>
      {errors.categoryId && <Text style={styles.errorText}>{errors.categoryId}</Text>}

      <Text style={styles.label}>Severity *</Text>
      <View style={styles.chipWrap}>
        {SEVERITIES.map((sev) => (
          <Pressable
            key={sev}
            onPress={() => setSeverity(sev)}
            style={[styles.chip, severity === sev && styles.chipActive]}
          >
            <Text style={styles.chipText}>{sev.toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Description * (min 10 chars)</Text>
      <TextInput
        accessibilityLabel="Incident Description"
        value={description}
        onChangeText={setDescription}
        multiline
        numberOfLines={4}
        placeholder="Describe observed ground conditions..."
        placeholderTextColor={FIELD_THEME.textMuted}
        style={[styles.input, { minHeight: 90, textAlignVertical: 'top' }]}
      />
      {errors.description && <Text style={styles.errorText}>{errors.description}</Text>}

      <View style={styles.card}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={styles.label}>GPS Location</Text>
          <Pressable
            disabled={gpsLoading}
            onPress={() => void handleAcquireGps()}
            style={styles.smallBtn}
          >
            <Text style={styles.smallBtnText}>
              {gpsLoading ? 'Acquiring...' : 'Capture Current GPS'}
            </Text>
          </Pressable>
        </View>
        {gpsMessage && <Text style={styles.muted}>{gpsMessage}</Text>}
        {gpsReading?.accuracyMeters != null && (
          <Text style={styles.muted}>
            Reported accuracy: ±{gpsReading.accuracyMeters} m at{' '}
            {new Date(gpsReading.acquiredAt).toLocaleTimeString()}
          </Text>
        )}
        <View style={styles.row}>
          <TextInput
            accessibilityLabel="Latitude"
            value={latitude}
            onChangeText={setLatitude}
            keyboardType="numeric"
            placeholder="Latitude (16.5062)"
            placeholderTextColor={FIELD_THEME.textMuted}
            style={[styles.input, { flex: 1 }]}
          />
          <TextInput
            accessibilityLabel="Longitude"
            value={longitude}
            onChangeText={setLongitude}
            keyboardType="numeric"
            placeholder="Longitude (80.6480)"
            placeholderTextColor={FIELD_THEME.textMuted}
            style={[styles.input, { flex: 1 }]}
          />
        </View>
        {errors.coordinates && <Text style={styles.errorText}>{errors.coordinates}</Text>}
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Evidence Media ({attachments.length} attached)</Text>
        <View style={styles.row}>
          <Pressable onPress={() => void handleCapturePhoto()} style={styles.smallBtn}>
            <Text style={styles.smallBtnText}>Camera Photo</Text>
          </Pressable>
          <Pressable onPress={() => void handlePickGallery()} style={styles.smallBtn}>
            <Text style={styles.smallBtnText}>Gallery</Text>
          </Pressable>
          <Pressable onPress={() => void handlePickAudio()} style={styles.smallBtn}>
            <Text style={styles.smallBtnText}>Audio</Text>
          </Pressable>
        </View>
        {mediaMessage && <Text style={styles.errorText}>{mediaMessage}</Text>}
        {attachments.map((a) => (
          <Text key={a.evidenceId} style={styles.muted}>
            • {a.fileName} ({a.mediaType})
          </Text>
        ))}
      </View>

      <Text style={styles.label}>Observed Date & Time (ISO)</Text>
      <TextInput
        accessibilityLabel="Observed Date and Time"
        value={observedAt}
        onChangeText={setObservedAt}
        style={styles.input}
      />

      <Text style={styles.label}>Estimated Affected Population (Optional)</Text>
      <TextInput
        accessibilityLabel="Estimated Affected Population"
        value={population}
        onChangeText={setPopulation}
        keyboardType="numeric"
        placeholder="Estimate only"
        placeholderTextColor={FIELD_THEME.textMuted}
        style={styles.input}
      />

      <Pressable
        accessibilityRole="button"
        onPress={handleProceedToReview}
        style={[styles.btn, styles.primaryBtn, { marginTop: 10 }]}
      >
        <Text style={styles.btnText}>Review Report</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: FIELD_THEME.bg },
  content: { padding: 16, gap: 10 },
  card: {
    backgroundColor: FIELD_THEME.surface,
    borderColor: FIELD_THEME.border,
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    gap: 8,
  },
  title: { fontSize: 17, fontWeight: '700', color: FIELD_THEME.text },
  muted: { fontSize: 12, color: FIELD_THEME.textMuted },
  label: { fontSize: 13, fontWeight: '600', color: FIELD_THEME.text, marginTop: 4 },
  value: { fontSize: 14, color: FIELD_THEME.text, marginTop: 2 },
  reviewRow: { borderBottomColor: FIELD_THEME.border, borderBottomWidth: 1, paddingBottom: 8 },
  input: {
    backgroundColor: FIELD_THEME.surface,
    borderColor: FIELD_THEME.border,
    borderWidth: 1,
    borderRadius: 8,
    color: FIELD_THEME.text,
    fontSize: 15,
    padding: 12,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    backgroundColor: FIELD_THEME.surface,
    borderColor: FIELD_THEME.border,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipActive: { backgroundColor: FIELD_THEME.primary, borderColor: '#38bdf8' },
  chipText: { color: FIELD_THEME.text, fontSize: 12, fontWeight: '600' },
  row: { flexDirection: 'row', gap: 10 },
  btn: { flex: 1, paddingVertical: 14, borderRadius: 8, alignItems: 'center' },
  primaryBtn: { backgroundColor: FIELD_THEME.primary },
  secondaryBtn: { backgroundColor: FIELD_THEME.surfaceAlt },
  btnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  smallBtn: {
    backgroundColor: FIELD_THEME.surfaceAlt,
    borderColor: FIELD_THEME.border,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  smallBtnText: { color: '#38bdf8', fontSize: 12, fontWeight: '600' },
  previewImg: { width: '100%', height: 220, borderRadius: 8, backgroundColor: '#000' },
  errorText: { color: '#fda4af', fontSize: 12 },
  successBox: {
    backgroundColor: '#052e16',
    borderColor: FIELD_THEME.success,
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
  },
  successText: { color: '#bbf7d0', fontSize: 13, fontWeight: '600' },
});
