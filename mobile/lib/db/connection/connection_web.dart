/// Web database connection via Drift's WASM backend (sqlite3.wasm + shared worker).
///
/// Requires the following files in web/:
///   - sqlite3.wasm   (from the sqlite3 pub package's asset)
///   - drift_worker.js (compiled from lib/db/drift_worker.dart)
import 'package:drift/drift.dart';
import 'package:drift/wasm.dart';

/// In-memory database for web — unit tests on web are not supported.
DatabaseConnection openInMemoryConnection() {
  throw UnsupportedError(
    'AppDatabase.memory() is not supported on web. '
    'Run unit tests on a native platform (VM).',
  );
}

DatabaseConnection openConnection() {
  return DatabaseConnection.delayed(Future(() async {
    final db = await WasmDatabase.open(
      databaseName: 'cortex',
      sqlite3Uri: Uri.parse('sqlite3.wasm'),
      driftWorkerUri: Uri.parse('drift_worker.js'),
    );

    if (db.missingFeatures.isNotEmpty) {
      // Log missing browser features (e.g. no SharedArrayBuffer) — not fatal.
      // ignore: avoid_print
      print(
        '[Drift/Web] Using ${db.chosenImplementation} due to missing: '
        '${db.missingFeatures}',
      );
    }

    return db.resolvedExecutor;
  }));
}
