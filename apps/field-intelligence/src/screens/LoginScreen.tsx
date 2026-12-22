import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { FIELD_THEME } from '../theme/tokens';

export interface LoginScreenProps {
  initialError?: string | null;
  onSignIn: (email: string, password: string) => Promise<string | null>;
}

export function LoginScreen({ initialError = null, onSignIn }: LoginScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      setError('Enter your official email and password.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const err = await onSignIn(email, password);
    if (err) setError(err);
    setSubmitting(false);
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.container}
    >
      <View style={styles.card}>
        <Text style={styles.brand}>TRINETRA FIELD</Text>
        <Text style={styles.subtitle}>Andhra Pradesh Disaster Field Intelligence</Text>

        <Text style={styles.label}>Official Officer Email</Text>
        <TextInput
          accessibilityLabel="Official Officer Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="officer@ap.gov.in"
          placeholderTextColor={FIELD_THEME.textMuted}
          style={styles.input}
        />

        <Text style={styles.label}>Password</Text>
        <TextInput
          accessibilityLabel="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder="Enter password"
          placeholderTextColor={FIELD_THEME.textMuted}
          style={styles.input}
        />

        {error && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sign In"
          disabled={submitting}
          onPress={() => void handleLogin()}
          style={[styles.button, submitting && styles.buttonDisabled]}
        >
          {submitting ? (
            <ActivityIndicator color={FIELD_THEME.primaryText} />
          ) : (
            <Text style={styles.buttonText}>Sign In</Text>
          )}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: FIELD_THEME.bg,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: FIELD_THEME.surface,
    borderColor: FIELD_THEME.border,
    borderWidth: 1,
    borderRadius: 10,
    padding: 20,
  },
  brand: {
    fontSize: 20,
    fontWeight: '700',
    color: '#38bdf8',
    letterSpacing: 1.2,
  },
  subtitle: {
    fontSize: 13,
    color: FIELD_THEME.textMuted,
    marginBottom: 20,
    marginTop: 4,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: FIELD_THEME.text,
    marginBottom: 6,
  },
  input: {
    backgroundColor: FIELD_THEME.bg,
    borderColor: FIELD_THEME.border,
    borderWidth: 1,
    borderRadius: 8,
    color: FIELD_THEME.text,
    fontSize: 15,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 14,
  },
  errorBox: {
    backgroundColor: '#4c0519',
    borderColor: FIELD_THEME.danger,
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    marginBottom: 14,
  },
  errorText: {
    color: '#fecdd3',
    fontSize: 13,
  },
  button: {
    backgroundColor: FIELD_THEME.primary,
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: FIELD_THEME.primaryText,
    fontSize: 15,
    fontWeight: '700',
  },
});
