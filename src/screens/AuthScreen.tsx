import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { supabase } from '../lib/supabase';
import { DoubleBezelCard } from '../components/DoubleBezelCard';
import { isEmailAlreadyRegistered } from '../utils/authHelpers';
import { useTheme } from '../hooks/useTheme';

export const AuthScreen: React.FC = () => {
  const { t } = useTranslation();
  const { resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const VERIFIED_REDIRECT_URL = 'https://vulcan1202.github.io/Digital-Garage/verified.html';

  const handleSubmit = async () => {
    if (!email.trim() || !password.trim()) {
      Alert.alert(t('auth.requiredTitle'), t('auth.requiredMsg'));
      return;
    }

    setIsLoading(true);
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password: password.trim(),
        });
        if (error) {
          // 精確使用 error.code 判斷信箱未驗證，提供重新寄發驗證信按鈕
          if (error.code === 'email_not_confirmed') {
            Alert.alert(
              t('auth.emailUnverifiedTitle'),
              t('auth.emailUnverifiedMsg'),
              [
                { text: t('auth.tryLater'), style: 'cancel' },
                {
                  text: t('auth.resendVerification'),
                  onPress: async () => {
                    setIsLoading(true);
                    try {
                      const { error: resendErr } = await supabase.auth.resend({
                        type: 'signup',
                        email: email.trim(),
                        options: {
                          emailRedirectTo: VERIFIED_REDIRECT_URL,
                        },
                      });
                      if (resendErr) {
                        if (resendErr.code === 'over_email_send_rate_limit') {
                          Alert.alert(t('auth.rateLimitTitle'), t('auth.rateLimitResendMsg'));
                        } else {
                          Alert.alert(t('auth.resendFailedTitle'), resendErr.message);
                        }
                      } else {
                        Alert.alert(t('auth.resentTitle'), t('auth.resentMsg'));
                      }
                    } finally {
                      setIsLoading(false);
                    }
                  },
                },
              ]
            );
            return;
          }

          let errorTitle = t('auth.loginFailedTitle');
          let errorMessage = t('auth.loginFailedDefault');

          const msg = (error.message || '').toLowerCase();
          if (msg.includes('invalid login credentials') || msg.includes('invalid_grant')) {
            errorMessage = t('auth.invalidCredentials');
          } else if (msg.includes('user not found')) {
            errorMessage = t('auth.userNotFound');
          } else if (msg.includes('network') || msg.includes('fetch') || msg.includes('failed to fetch')) {
            errorTitle = t('auth.networkErrorTitle');
            errorMessage = t('auth.networkErrorMsg');
          } else if (msg.includes('too many requests')) {
            errorTitle = t('auth.tooManyAttemptsTitle');
            errorMessage = t('auth.tooManyAttemptsMsg');
          } else {
            errorMessage = error.message || errorMessage;
          }

          Alert.alert(errorTitle, errorMessage);
        }
      } else {
        const { error, data } = await supabase.auth.signUp({
          email: email.trim(),
          password: password.trim(),
          options: {
            emailRedirectTo: VERIFIED_REDIRECT_URL,
          },
        });
        // 優先檢查是否為「信箱已被註冊」情境
        if (isEmailAlreadyRegistered(error, data)) {
          Alert.alert(
            t('auth.emailRegisteredTitle'),
            t('auth.emailRegisteredMsg', { email: email.trim() }),
            [
              { text: t('auth.later'), style: 'cancel' },
              { text: t('auth.goToLogin'), onPress: () => setMode('login') },
            ]
          );
          return;
        }

        if (error) {
          if (error.code === 'over_email_send_rate_limit') {
            Alert.alert(
              t('auth.rateLimitTitle'),
              t('auth.rateLimitSignupMsg')
            );
          } else {
            Alert.alert(t('auth.signupFailedTitle'), error.message || t('auth.signupFailedFallback'));
          }
        } else if (data.session) {
          Alert.alert(t('auth.signupSuccessTitle'), t('auth.signupSuccessMsg'));
        } else {
          Alert.alert(
            t('auth.verifySentTitle'),
            t('auth.verifySentMsg', { email: email.trim() }),
            [{ text: t('auth.gotIt'), onPress: () => setMode('login') }]
          );
        }
      }
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      if (rawMsg.includes('Unable to resolve host') || rawMsg.includes('placeholder.supabase.co')) {
        Alert.alert(
          t('auth.supabaseMissingTitle'),
          t('auth.supabaseMissingMsg')
        );
      } else {
        Alert.alert(t('auth.networkErrorTitle'), rawMsg);
      }
    } finally {
      setIsLoading(false);
    }
  };


  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      className="flex-1 bg-paper-bg dark:bg-garage-bg"
    >
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }}
        keyboardShouldPersistTaps="handled"
      >
        {/* Brand / Header */}
        <View className="items-center mb-8">
          <Image
            source={require('../../assets/icon.png')}
            className="w-24 h-24 rounded-3xl mb-4 shadow-2xl border border-amber-400/30"
            resizeMode="cover"
          />
          <View className="px-3 py-1 rounded-full bg-racing-orange/10 border border-racing-orange/30 mb-2">
            <Text className="text-[10px] font-mono tracking-[0.25em] text-racing-orange font-bold uppercase">
              HIGH-PERFORMANCE TELEMETRY
            </Text>
          </View>
          <Text className="text-3xl font-black text-metal-900 dark:text-ink-primary tracking-tight">
            {t('common.appName')}
          </Text>
          <Text className="text-xs text-metal-600 dark:text-ink-muted font-mono mt-1">
            DIGITAL GARAGE LIFECYCLE PLATFORM
          </Text>
        </View>

        {/* Auth Form (Doppelrand Card) */}
        <DoubleBezelCard innerClassName="p-6">
          {/* Mode Switcher Tabs */}
          <View className="flex-row bg-metal-100 dark:bg-garage-bg p-1 rounded-xl border border-paper-border dark:border-garage-border mb-6">
            <TouchableOpacity
              onPress={() => setMode('login')}
              className={`flex-1 py-2.5 rounded-lg items-center ${
                mode === 'login' ? 'bg-metal-200 border border-black/10 dark:bg-garage-elevated dark:border-garage-border' : ''
              }`}
            >
              <Text
                className={`text-xs font-mono font-bold ${
                  mode === 'login' ? 'text-racing-orange' : 'text-metal-600 dark:text-ink-muted'
                }`}
              >
                {t('auth.loginTab')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setMode('register')}
              className={`flex-1 py-2.5 rounded-lg items-center ${
                mode === 'register' ? 'bg-metal-200 border border-black/10 dark:bg-garage-elevated dark:border-garage-border' : ''
              }`}
            >
              <Text
                className={`text-xs font-mono font-bold ${
                  mode === 'register' ? 'text-racing-orange' : 'text-metal-600 dark:text-ink-muted'
                }`}
              >
                {t('auth.registerTab')}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Email Input */}
          <View className="mb-4">
            <Text className="text-[11px] font-mono text-metal-600 dark:text-ink-muted uppercase tracking-wider mb-1.5">
              {t('auth.emailLabel')}
            </Text>
            <View className="flex-row items-center bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border rounded-xl px-3.5 py-3 focus:border-racing-orange">
              <Ionicons name="mail-outline" size={18} color="#71717a" />
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="driver@garage.com"
                placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                autoCapitalize="none"
                keyboardType="email-address"
                className="flex-1 ml-2.5 text-metal-900 dark:text-ink-primary font-mono text-sm"
              />
            </View>
          </View>

          {/* Password Input */}
          <View className="mb-6">
            <Text className="text-[11px] font-mono text-metal-600 dark:text-ink-muted uppercase tracking-wider mb-1.5">
              {t('auth.passwordLabel')}
            </Text>
            <View className="flex-row items-center bg-metal-100 dark:bg-garage-bg border border-paper-border dark:border-garage-border rounded-xl px-3.5 py-3 focus:border-racing-orange">
              <Ionicons name="lock-closed-outline" size={18} color="#71717a" />
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor={isDark ? '#8f8f96' : '#71717a'}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                className="flex-1 ml-2.5 text-metal-900 dark:text-ink-primary font-mono text-sm"
              />
              <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={18}
                  color="#71717a"
                />
              </TouchableOpacity>
            </View>
          </View>

          {/* Submit Button (Nested Button-in-Button CTA) */}
          <TouchableOpacity
            onPress={handleSubmit}
            disabled={isLoading}
            activeOpacity={0.88}
            className="rounded-full bg-racing-orange px-6 py-3.5 flex-row items-center justify-between shadow-lg shadow-racing-orange/30"
          >
            <Text className="text-black font-black text-sm font-mono tracking-wide">
              {isLoading
                ? t('auth.verifying')
                : mode === 'login'
                ? t('auth.enterGarage')
                : t('auth.createGarage')}
            </Text>

            <View className="w-8 h-8 rounded-full bg-black/15 items-center justify-center">
              {isLoading ? (
                <ActivityIndicator size="small" color="#000" />
              ) : (
                <Ionicons name="arrow-forward" size={16} color="#000" />
              )}
            </View>
          </TouchableOpacity>
        </DoubleBezelCard>

        {/* Footer info */}
        <View className="mt-8 items-center">
          <Text className="text-[11px] font-mono text-metal-500 dark:text-ink-faint">
            SECURE ACCESS VIA SUPABASE AUTH & RLS
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};
