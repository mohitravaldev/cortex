import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import 'models/note.dart';
import 'providers/auth_provider.dart';
import 'screens/login_screen.dart';
import 'screens/register_screen.dart';
import 'screens/notes_list_screen.dart';
import 'screens/note_editor_screen.dart';
import 'screens/chat_screen.dart';

final routerProvider = Provider<GoRouter>((ref) {
  final authState = ref.watch(authNotifierProvider);

  return GoRouter(
    initialLocation: '/login',
    // ─── Auth redirect ────────────────────────────────────────────────────────
    redirect: (context, state) {
      // Still loading — don't redirect yet
      if (authState.isLoading) return null;

      final isLoggedIn = authState.valueOrNull != null;
      final loc = state.matchedLocation;
      final isAuthRoute = loc == '/login' || loc == '/register';

      if (!isLoggedIn && !isAuthRoute) return '/login';
      if (isLoggedIn && isAuthRoute) return '/notes';
      return null;
    },
    // ─── Routes ───────────────────────────────────────────────────────────────
    routes: [
      GoRoute(
        path: '/login',
        builder: (_, __) => const LoginScreen(),
      ),
      GoRoute(
        path: '/register',
        builder: (_, __) => const RegisterScreen(),
      ),
      GoRoute(
        path: '/notes',
        builder: (_, __) => const NotesListScreen(),
      ),
      GoRoute(
        path: '/note-editor',
        builder: (context, state) {
          final note = state.extra as Note?;
          return NoteEditorScreen(note: note);
        },
      ),
      GoRoute(
        path: '/chat',
        builder: (_, __) => const ChatScreen(),
      ),
    ],
  );
});
