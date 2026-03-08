/// Stub — resolved at compile time by the conditional import in app_database.dart.
/// At runtime this should never be reached; the platform-specific file is used.
import 'package:drift/drift.dart';

DatabaseConnection openConnection() {
  throw UnsupportedError('No database connection available for this platform.');
}

DatabaseConnection openInMemoryConnection() {
  throw UnsupportedError('No database connection available for this platform.');
}
