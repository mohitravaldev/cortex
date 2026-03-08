import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:flutter_hooks/flutter_hooks.dart';
import '../providers/auth_provider.dart';

String _friendlyError(Object? err) {
  final msg = err?.toString() ?? '';
  if (msg.contains('SocketException') || msg.contains('Connection refused')) {
    return 'Cannot reach server. Check your network or API URL.';
  }
  if (msg.contains('401') || msg.contains('Unauthorized')) {
    return 'Invalid email or password.';
  }
  if (msg.contains('400')) return 'Invalid request — check your input.';
  if (msg.contains('500')) return 'Server error — try again later.';
  return 'Login failed: $msg';
}

class LoginScreen extends HookConsumerWidget {
  const LoginScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final emailCtrl = useTextEditingController();
    final passCtrl = useTextEditingController();
    final isLoading = useState(false);
    final errorMsg = useState<String?>(null);

    Future<void> submit() async {
      if (emailCtrl.text.isEmpty || passCtrl.text.isEmpty) return;
      isLoading.value = true;
      errorMsg.value = null;

      // AsyncValue.guard() in AuthNotifier.login() catches errors internally
      // and stores them as AsyncValue.error — it does NOT rethrow. A try/catch
      // here will never fire. Read the state after the call instead.
      await ref
          .read(authNotifierProvider.notifier)
          .login(emailCtrl.text.trim(), passCtrl.text);

      if (!context.mounted) return;
      isLoading.value = false;

      final authState = ref.read(authNotifierProvider);
      debugPrint('[LoginScreen] auth state after login: $authState');

      if (authState.hasError) {
        final err = authState.error;
        debugPrint('[LoginScreen] login error: $err');
        errorMsg.value = _friendlyError(err);
      } else if (authState.hasValue && authState.value != null) {
        context.go('/notes');
      } else {
        // Unexpected null user with no error
        errorMsg.value = 'Login failed — please try again.';
      }
    }

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Icon(Icons.auto_awesome, size: 64, color: Color(0xFF6366F1)),
                const SizedBox(height: 8),
                const Text(
                  'Cortex',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 32, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 4),
                const Text(
                  'Your AI-powered assistant',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Colors.grey),
                ),
                const SizedBox(height: 40),
                if (errorMsg.value != null) ...[
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.red.shade50,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(
                      errorMsg.value!,
                      style: TextStyle(color: Colors.red.shade700),
                    ),
                  ),
                  const SizedBox(height: 16),
                ],
                TextField(
                  controller: emailCtrl,
                  keyboardType: TextInputType.emailAddress,
                  decoration: const InputDecoration(
                    labelText: 'Email',
                    prefixIcon: Icon(Icons.email_outlined),
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 16),
                TextField(
                  controller: passCtrl,
                  obscureText: true,
                  onSubmitted: (_) => submit(),
                  decoration: const InputDecoration(
                    labelText: 'Password',
                    prefixIcon: Icon(Icons.lock_outlined),
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 24),
                FilledButton(
                  onPressed: isLoading.value ? null : submit,
                  child: isLoading.value
                      ? const SizedBox(
                          height: 20,
                          width: 20,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Text('Sign In'),
                ),
                const SizedBox(height: 12),
                TextButton(
                  onPressed: () => context.push('/register'),
                  child: const Text("Don't have an account? Register"),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
