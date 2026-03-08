/// Native (Android / iOS / desktop) database connection via SQLite FFI.
import 'dart:io';

import 'package:drift/drift.dart';
import 'package:drift/native.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

DatabaseConnection openConnection() {
  return DatabaseConnection.delayed(Future(() async {
    final dbFolder = await getApplicationDocumentsDirectory();
    final file = File(p.join(dbFolder.path, 'cortex.sqlite'));
    return DatabaseConnection(NativeDatabase.createInBackground(file));
  }));
}

/// In-memory database for unit tests — native only.
DatabaseConnection openInMemoryConnection() =>
    DatabaseConnection(NativeDatabase.memory());
