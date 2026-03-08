# Cortex Mobile App

Flutter cross-platform app for Android, iOS, and Windows.

## Prerequisites

- Flutter SDK 3.x (`flutter --version`)
- Dart SDK 3.3+

## Setup

### 1. Get dependencies

```bash
flutter pub get
```

### 2. Code generation (Drift, Freezed, Riverpod)

```bash
dart run build_runner build --delete-conflicting-outputs
```

### 3. Configure the API URL

Edit `lib/services/api_service.dart` and set `_baseUrl` to point to your backend (default: `http://10.0.2.2:3000/api/v1` for Android emulator).

## Run

### Android / iOS

```bash
flutter run
```

### Windows

```bash
flutter run -d windows
```

## Build

### Android APK

```bash
flutter build apk --release
```

### Android App Bundle

```bash
flutter build appbundle --release
```

### iOS

```bash
flutter build ios --release
```

### Windows

```bash
flutter build windows --release
```

## Architecture

```
lib/
├── main.dart               Entry point, ProviderScope
├── app.dart                MaterialApp + routes
├── db/
│   └── app_database.dart   Drift local DB (mirrors backend schema)
├── models/                 Freezed immutable data models
├── providers/              Riverpod providers + notifiers
│   ├── auth_provider.dart
│   ├── notes_provider.dart
│   ├── chat_provider.dart
│   ├── pos_provider.dart
│   └── sync_provider.dart
├── screens/
│   ├── login_screen.dart
│   ├── register_screen.dart
│   ├── notes_list_screen.dart
│   ├── note_editor_screen.dart
│   ├── pos_upload_screen.dart
│   └── chat_screen.dart
├── services/
│   ├── api_service.dart    Dio HTTP client with auth interceptor
│   ├── auth_service.dart   JWT management
│   └── storage_service.dart Secure storage wrapper
└── widgets/
    └── sync_status_widget.dart
```

## Testing

```bash
flutter test
```
