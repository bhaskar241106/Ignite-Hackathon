# TRINETRA Field Intelligence Android App

**Package:** `in.gov.ap.trinetra.field`  
**Stack:** React Native, Expo 52 (Android-first), TypeScript, `expo-sqlite`, `expo-file-system`, `@react-native-community/netinfo`, `@trinetra/api-client`, `@trinetra/validation`

## Offline-First Architecture (`src/offline/`)

```text
Mobile UI -> OfflineFirstFieldRepository -> SQLite (trinetra_field.db) + FileSystem (trinetra-media/)
                                                |
                                          syncEngine.ts (Incidents -> Observations -> Media)
                                                |
                                       @trinetra/api-client -> Supabase (PostGIS + Private Storage)
```

- **SQLite Schema v1 (`src/offline/sqliteDb.ts`):** `app_metadata`, `local_incidents`, `local_observations`, `local_evidence`, `submission_queue`, `media_upload_queue`, `sync_attempts`, `sync_conflicts` with `PRAGMA foreign_keys = ON` and crash/restart recovery (`processing`/`uploading` -> `pending`).
- **Persistent Media (`src/offline/localMediaStore.ts`):** Copies captured/picked files into `${documentDirectory}trinetra-media/<incidentId>/<evidenceId>-<filename>` before queuing. Local files are never deleted before remote upload confirmation.
- **Conflict Resolution (`src/offline/conflictResolver.ts`):** Compares `server_updated_at` against remote `updated_at`; safe non-conflicting fields merge cleanly, while critical field conflicts (`title`, `severity`, `description`) preserve both snapshots in `sync_conflicts` and mark `needs_attention`.
- **Background Limitations:** Triggers on NetInfo connectivity return, AppState foreground resume, app startup, and manual **Sync Now** (`SyncDashboardScreen`). Android battery optimization prevents guaranteeing continuous background execution.

## USB Physical-Device Testing

1. Install JDK 17+ and Android SDK Platform-Tools (`adb`).
2. Enable **USB debugging** on your Android phone and verify `adb devices`.
3. Run `npx expo run:android --device` (or Expo Go for compatible JS flows) and execute Tests A–G.
