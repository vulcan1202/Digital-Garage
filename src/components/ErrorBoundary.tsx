import React, { Component, ErrorInfo, ReactNode } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import i18n from '../i18n';
import { errorReporter } from '../services/errorReporter';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorCode: string;
  requestId?: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorCode: '',
  };

  public static getDerivedStateFromError(_: Error): State {
    return {
      hasError: true,
      errorCode: 'ERR_UI_RENDER',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    // 捕捉例外並發送至 Sentry 相容層 (帶入 componentStack)
    errorReporter.captureException(error, {
      componentStack: errorInfo.componentStack || undefined,
    });
  }

  private handleRetry = () => {
    // 安全重置狀態：僅清除 hasError 觸發重新渲染，絕不清除 SecureStore 使用者登入 Session
    this.setState({
      hasError: false,
      errorCode: '',
      requestId: undefined,
    });
  };

  public render() {
    if (this.state.hasError) {
      return (
        <View className="flex-1 bg-paper-bg dark:bg-garage-bg items-center justify-center p-6">
          <View className="w-16 h-16 rounded-full bg-amber-500/10 border border-amber-500/20 items-center justify-center mb-6">
            <Ionicons name="warning-outline" size={32} color="#f59e0b" />
          </View>

          <Text className="text-metal-900 dark:text-ink-primary text-xl font-bold tracking-wider mb-2 text-center">
            {i18n.t('errors.title')}
          </Text>

          <Text className="text-metal-600 dark:text-ink-muted text-sm text-center leading-6 mb-6">
            {i18n.t('errors.description')}
          </Text>

          {this.state.errorCode ? (
            <View className="bg-paper-card/80 dark:bg-garage-card/80 border border-paper-border dark:border-garage-border rounded-lg px-4 py-2 mb-6">
              <Text className="text-metal-500 dark:text-ink-faint text-xs font-mono text-center">
                {i18n.t('errors.code', { code: this.state.errorCode })}
              </Text>
            </View>
          ) : null}

          <TouchableOpacity
            onPress={this.handleRetry}
            activeOpacity={0.8}
            className="w-full max-w-xs py-3.5 rounded-xl bg-metal-200 dark:bg-garage-elevated border border-black/10 dark:border-garage-borderHighlight items-center justify-center"
          >
            <Text className="text-amber-500 font-bold tracking-widest text-sm uppercase">
              {i18n.t('errors.retry')}
            </Text>
          </TouchableOpacity>
        </View>
      );
    }

    return this.props.children;
  }
}
