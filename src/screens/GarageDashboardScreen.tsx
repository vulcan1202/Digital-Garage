import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { DoubleBezelCard } from '../components/DoubleBezelCard';
import { useVehicles, useDeleteVehicle, useVehiclePhotos } from '../hooks/queries/useVehicles';
import { useRefuels, useDeleteRefuel } from '../hooks/queries/useFuel';
import { useReminders, useCompleteReminder, useDeleteReminder } from '../hooks/queries/useReminders';
import { useRecurringStatus, useDeleteRecurringExpense } from '../hooks/queries/useRecurringExpenses';
import { useModifications, useDeleteModification } from '../hooks/queries/useModifications';
import { useMaintenanceRecords, useDeleteMaintenanceRecord } from '../hooks/queries/useMaintenance';
import { calculateVehicleTotalCost, calculateAverageCostPerKm } from '../utils/calculators/costCalculator';
import { calculateAverageFuelCostPerKm, calculateFuelEconomy } from '../utils/calculators/fuelCalculator';
import { evaluateReminderStatus } from '../utils/calculators/reminderCalculator';
import { ModificationRow, RefuelRow, MaintenanceRecordRow, MaintenanceRecordType, RecurringExpenseRow } from '../types/database';
import { recurringExpenseService } from '../services/recurringExpenseService';

// 模態窗群組
import { AddVehicleModal } from '../components/modals/AddVehicleModal';
import { EditVehicleModal } from '../components/modals/EditVehicleModal';
import { AddRefuelModal } from '../components/modals/AddRefuelModal';
import { EditRefuelModal } from '../components/modals/EditRefuelModal';
import { AddMaintenanceModal } from '../components/modals/AddMaintenanceModal';
import { EditMaintenanceModal } from '../components/modals/EditMaintenanceModal';
import { AddReminderModal } from '../components/modals/AddReminderModal';
import { AddRecurringExpenseModal } from '../components/modals/AddRecurringExpenseModal';
import { EditRecurringExpenseModal } from '../components/modals/EditRecurringExpenseModal';
import { AddModificationModal } from '../components/modals/AddModificationModal';
import { EditModificationModal } from '../components/modals/EditModificationModal';
import { VehiclePhotoGalleryModal } from '../components/modals/VehiclePhotoGalleryModal';
import { ImageViewerModal } from '../components/modals/ImageViewerModal';

// 6 大車輛資訊分頁 Hub Tabs
import { OverviewTab } from '../components/garage/OverviewTab';
import { RecordsTab } from '../components/garage/RecordsTab';
import { ModificationsTab } from '../components/garage/ModificationsTab';
import { PhotosHubTab } from '../components/garage/PhotosHubTab';
import { AnalyticsTab } from '../components/garage/AnalyticsTab';
import { RemindersTab } from '../components/garage/RemindersTab';
import { networkMonitor, ServerStatusInfo, SERVER_REGION_CODE } from '../services/networkMonitor';
import { syncQueue } from '../services/syncQueue';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../hooks/useTheme';

export type VehicleHubTab = 'overview' | 'records' | 'modifications' | 'photos' | 'analytics' | 'reminders';

interface GarageDashboardScreenProps {
  onNavigateToTimeline: (vehicleId: number) => void;
  onNavigateToModDetail: (modId: number) => void;
  onNavigateToInfo: () => void;
}

export const GarageDashboardScreen: React.FC<GarageDashboardScreenProps> = ({
  onNavigateToTimeline,
  onNavigateToModDetail,
  onNavigateToInfo,
}) => {
  const { t } = useTranslation();
  const { resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';
  const { data: vehicles = [], isLoading: isLoadingVehicles } = useVehicles();
  const deleteVehicleMutation = useDeleteVehicle();
  const completeReminderMutation = useCompleteReminder();
  const deleteReminderMutation = useDeleteReminder();
  const deleteModMutation = useDeleteModification();
  const deleteRefuelMutation = useDeleteRefuel();
  const deleteMaintenanceMutation = useDeleteMaintenanceRecord();
  const deleteRecurringMutation = useDeleteRecurringExpense();

  const [selectedVehicleId, setSelectedVehicleId] = useState<number | null>(null);

  // 當前選取的 Hub Tab (預設 overview)
  const [activeTab, setActiveTab] = useState<VehicleHubTab>('overview');

  // Modals state
  const [isAddVehicleOpen, setIsAddVehicleOpen] = useState(false);
  const [isEditVehicleOpen, setIsEditVehicleOpen] = useState(false);
  const [isAddRefuelOpen, setIsAddRefuelOpen] = useState(false);
  const [isAddMaintenanceOpen, setIsAddMaintenanceOpen] = useState(false);
  const [initialMaintType, setInitialMaintType] = useState<MaintenanceRecordType>('maintenance');
  const [isAddReminderOpen, setIsAddReminderOpen] = useState(false);
  const [isAddRecurringOpen, setIsAddRecurringOpen] = useState(false);
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  const [viewerImages, setViewerImages] = useState<Array<{ uri: string; title?: string }> | null>(null);

  const [isAddModOpen, setIsAddModOpen] = useState(false);
  const [editingMod, setEditingMod] = useState<ModificationRow | null>(null);
  const [editingRefuel, setEditingRefuel] = useState<RefuelRow | null>(null);
  const [editingMaintenance, setEditingMaintenance] = useState<MaintenanceRecordRow | null>(null);
  const [editingRecurring, setEditingRecurring] = useState<RecurringExpenseRow | null>(null);

  // 離線與同步狀態管理
  const [serverStatus, setServerStatus] = useState<ServerStatusInfo>(networkMonitor.getServerStatus());
  const [syncQueueItems, setSyncQueueItems] = useState(syncQueue.getQueue());
  const [failedSyncItems, setFailedSyncItems] = useState(syncQueue.getFailedMutations());

  useEffect(() => {
    const unsubNet = networkMonitor.addListener((_, status) => {
      setServerStatus(status || networkMonitor.getServerStatus());
    });
    const unsubQueue = syncQueue.subscribe(() => {
      setSyncQueueItems(syncQueue.getQueue());
      setFailedSyncItems(syncQueue.getFailedMutations());
    });
    return () => {
      unsubNet();
      unsubQueue();
    };
  }, []);

  const handleStatusBadgePress = async () => {
    if (failedSyncItems.length > 0) {
      const details = failedSyncItems
        .slice(0, 5)
        .map((item, idx) => `${idx + 1}. [${item.type}] ${item.errorMessage || t('dashboard.syncFailedDefault')}`)
        .join('\n');

      Alert.alert(
        t('serverStatus.retryFailedAlert'),
        t('dashboard.syncFailedDetail', {
          count: failedSyncItems.length,
          details,
          more: failedSyncItems.length > 5 ? t('dashboard.syncFailedMore') : '',
        }),
        [
          {
            text: t('common.actions.retry'),
            onPress: () => {
              failedSyncItems.forEach((item) => syncQueue.retryFailedMutation(item.id));
            },
          },
          {
            text: t('common.actions.clear'),
            style: 'destructive',
            onPress: () => syncQueue.clearFailedMutations(),
          },
          { text: t('common.actions.later'), style: 'cancel' },
        ]
      );
    } else if (!serverStatus.isOnline) {
      Alert.alert(
        t('serverStatus.dialogOffline'),
        t('serverStatus.offlineDetail', { count: syncQueueItems.length }),
        [
          {
            text: t('serverStatus.manualProbe'),
            onPress: async () => {
              const updated = await networkMonitor.checkHealthZeroCost();
              if (updated.isOnline) {
                Alert.alert(t('serverStatus.online'), `${t('serverStatus.nodeRegion')}：${updated.region}\n${t('serverStatus.pingLatency')}：${updated.latencyMs ?? '--'} ms`);
              } else {
                Alert.alert(t('serverStatus.error'), t('dashboard.probeNoResponse'));
              }
            },
          },
          { text: t('common.actions.confirm'), style: 'cancel' },
        ]
      );
    } else if (syncQueueItems.length > 0) {
      Alert.alert(t('serverStatus.syncing'), t('serverStatus.syncingDetail', { count: syncQueueItems.length }));
    } else {
      Alert.alert(
        t('serverStatus.dialogOnline'),
        `${t('serverStatus.nodeRegion')}：${serverStatus.region}\n${t('serverStatus.pingLatency')}：${
          serverStatus.latencyMs !== null ? `${serverStatus.latencyMs} ms` : t('common.status.calculating')
        }`,
        [
          {
            text: t('serverStatus.manualProbe'),
            onPress: async () => {
              const updated = await networkMonitor.checkHealthZeroCost();
              Alert.alert(t('serverStatus.probeResult'), `${t('serverStatus.nodeRegion')}：${updated.region}\n${t('serverStatus.pingLatency')}：${updated.latencyMs ?? '--'} ms (${t('serverStatus.headPacket')})`);
            },
          },
          { text: t('common.actions.close'), style: 'cancel' },
        ]
      );
    }
  };

  // 當車輛清單加載後，預設選取第一台車
  const activeVehicle = useMemo(() => {
    if (!vehicles.length) return null;
    if (selectedVehicleId) {
      const found = vehicles.find((v) => v.id === selectedVehicleId);
      if (found) return found;
    }
    return vehicles[0];
  }, [vehicles, selectedVehicleId]);

  const activeId = activeVehicle ? activeVehicle.id : 0;

  // 取得選取車輛的各項業務資料以進行遙測計算
  const { data: refuels = [] } = useRefuels(activeId);
  const { data: maintenanceRecords = [] } = useMaintenanceRecords(activeId);
  const { data: reminders = [] } = useReminders(activeId);
  const { data: recurringStatuses = [] } = useRecurringStatus(activeId);
  const { data: modifications = [] } = useModifications(activeId);
  const { data: vehiclePhotos = [] } = useVehiclePhotos(activeId);

  // 遙測統計計算 (純函式 Calculators)
  const costStats = useMemo(() => {
    return calculateVehicleTotalCost(
      refuels,
      maintenanceRecords,
      modifications,
      activeVehicle?.purchase_price
    );
  }, [refuels, maintenanceRecords, modifications, activeVehicle]);

  // 累計行駛里程基準：以 activeVehicle.initial_mileage 為唯一起算原點
  const baseMileage = activeVehicle ? activeVehicle.initial_mileage : 0;

  const averageCostPerKm = useMemo(() => {
    if (!activeVehicle) return null;
    return calculateAverageCostPerKm(costStats.operationalCost, baseMileage, activeVehicle.current_mileage);
  }, [costStats.operationalCost, baseMileage, activeVehicle]);

  const ownershipCostPerKm = useMemo(() => {
    if (!activeVehicle || costStats.totalOwnershipCost === null) return null;
    return calculateAverageCostPerKm(costStats.totalOwnershipCost, baseMileage, activeVehicle.current_mileage);
  }, [costStats.totalOwnershipCost, baseMileage, activeVehicle]);

  const fuelStats = useMemo(() => {
    const avgCostKm = calculateAverageFuelCostPerKm(refuels);
    let latestEconomy = null;
    if (refuels.length >= 2) {
      latestEconomy = calculateFuelEconomy(refuels[0], refuels[1]);
    }
    return { avgCostKm, latestEconomy };
  }, [refuels]);

  // 保養提醒狀態過濾與統計
  const reminderEvals = useMemo(() => {
    if (!activeVehicle) return [];
    return reminders.map((r) => ({
      reminder: r,
      evaluation: evaluateReminderStatus(r, activeVehicle.current_mileage),
    }));
  }, [reminders, activeVehicle]);

  const alertCounts = useMemo(() => {
    let overdue = 0;
    let dueSoon = 0;
    reminderEvals.forEach((item) => {
      if (item.evaluation.status === 'OVERDUE') overdue++;
      if (item.evaluation.status === 'DUE_SOON') dueSoon++;
    });
    return { overdue, dueSoon };
  }, [reminderEvals]);

  const handleDeleteVehicle = () => {
    if (!activeVehicle) return;
    Alert.alert(
      t('vehicle.deleteVehicle'),
      t('vehicle.deleteVehicleConfirm', { name: `${activeVehicle.brand} ${activeVehicle.model}` }),
      [
        { text: t('common.actions.cancel'), style: 'cancel' },
        {
          text: t('common.actions.confirmDelete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteVehicleMutation.mutateAsync(activeVehicle.id);
              setSelectedVehicleId(null);
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : t('dashboard.deleteVehicleFailed');
              Alert.alert(t('dashboard.deleteFailedTitle'), msg);
            }
          },
        },
      ]
    );
  };

  const handleCompleteReminder = (reminderId: number, itemName: string) => {
    if (!activeVehicle) return;
    const today = new Date().toISOString().split('T')[0];
    Alert.alert(
      t('dashboard.completeReminderTitle'),
      t('dashboard.completeReminderMsg', {
        name: itemName,
        mileage: activeVehicle.current_mileage,
      }),
      [
        { text: t('common.actions.cancel'), style: 'cancel' },
        {
          text: t('dashboard.confirmComplete'),
          onPress: async () => {
            try {
              await completeReminderMutation.mutateAsync({
                id: reminderId,
                vehicleId: activeVehicle.id,
                completedMileage: activeVehicle.current_mileage,
                completedDate: today,
              });
              Alert.alert(t('dashboard.updatedTitle'), t('dashboard.reminderUpdatedMsg'));
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : t('dashboard.updateFailedMsg');
              Alert.alert(t('dashboard.updateFailedTitle'), msg);
            }
          },
        },
      ]
    );
  };

  const handleDeleteReminder = (reminderId: number, itemName: string) => {
    if (!activeVehicle) return;
    Alert.alert(t('dashboard.deleteReminderTitle'), t('dashboard.deleteReminderMsg', { name: itemName }), [
      { text: t('common.actions.cancel'), style: 'cancel' },
      {
        text: t('common.actions.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteReminderMutation.mutateAsync({
              id: reminderId,
              vehicleId: activeVehicle.id,
            });
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : t('dashboard.deleteFailedMsg');
            Alert.alert(t('dashboard.deleteFailedTitle'), msg);
          }
        },
      },
    ]);
  };

  const handleDeleteMod = (modId: number, itemName: string) => {
    if (!activeVehicle) return;
    Alert.alert(
      t('modifications.deleteModification'),
      t('modifications.deleteConfirm', { name: itemName }),
      [
        { text: t('common.actions.cancel'), style: 'cancel' },
        {
          text: t('common.actions.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteModMutation.mutateAsync({
                id: modId,
                vehicleId: activeVehicle.id,
              });
              Alert.alert(t('common.status.success'), t('common.status.success'));
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : t('common.status.error');
              Alert.alert(t('common.status.error'), msg);
            }
          },
        },
      ]
    );
  };

  const handleDeleteRefuel = (refuelId: number, _refuelDate: string) => {
    if (!activeVehicle) return;
    Alert.alert(
      t('fuel.deleteRefuel'),
      t('fuel.deleteRefuelConfirm'),
      [
        { text: t('common.actions.cancel'), style: 'cancel' },
        {
          text: t('common.actions.confirmDelete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteRefuelMutation.mutateAsync({
                id: refuelId,
                vehicleId: activeVehicle.id,
              });
              Alert.alert(t('common.status.success'), t('common.status.success'));
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : t('common.status.error');
              Alert.alert(t('common.status.error'), msg);
            }
          },
        },
      ]
    );
  };

  const handleDeleteMaintenance = (recordId: number, itemName: string) => {
    if (!activeVehicle) return;
    Alert.alert(
      t('maintenance.deleteRecord'),
      t('maintenance.deleteRecordConfirm', { name: itemName }),
      [
        { text: t('common.actions.cancel'), style: 'cancel' },
        {
          text: t('common.actions.confirmDelete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteMaintenanceMutation.mutateAsync({
                id: recordId,
                vehicleId: activeVehicle.id,
              });
              Alert.alert(t('common.status.success'), t('common.status.success'));
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : t('common.status.error');
              Alert.alert(t('common.status.error'), msg);
            }
          },
        },
      ]
    );
  };

  const handleEditRecurring = async (recordId: number) => {
    if (!activeVehicle) return;
    try {
      const record = await recurringExpenseService.getRecurringExpenseById(recordId);
      if (record) {
        setEditingRecurring(record);
      } else {
        Alert.alert(t('common.status.error'), t('recurring.validation.recordNotFound'));
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('recurring.validation.recordNotFound');
      Alert.alert(t('common.status.error'), msg);
    }
  };

  const handleDeleteRecurring = (recordId: number, title: string) => {
    if (!activeVehicle) return;
    Alert.alert(
      t('recurring.fields.deleteExpense'),
      t('recurring.fields.deleteConfirm', { title }),
      [
        { text: t('common.actions.cancel'), style: 'cancel' },
        {
          text: t('common.actions.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteRecurringMutation.mutateAsync({
                id: recordId,
                vehicleId: activeVehicle.id,
              });
              Alert.alert(t('common.status.success'), t('recurring.validation.deleteSuccess'));
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : t('common.status.error');
              Alert.alert(t('common.status.error'), msg);
            }
          },
        },
      ]
    );
  };

  // 開啟保養或維修 modal
  const handleOpenAddMaintenance = (type: MaintenanceRecordType = 'maintenance') => {
    setInitialMaintType(type);
    setIsAddMaintenanceOpen(true);
  };

  if (isLoadingVehicles) {
    return (
      <View className="flex-1 bg-paper-bg dark:bg-garage-bg items-center justify-center">
        <ActivityIndicator size="large" color="#ff6b00" />
        <Text className="text-metal-600 dark:text-ink-muted mt-4 text-xs tracking-widest uppercase">
          {t('common.status.initializing')}
        </Text>
      </View>
    );
  }

  return (
    <ScrollView className="flex-1 bg-paper-bg dark:bg-garage-bg" contentContainerStyle={{ paddingBottom: 60 }}>
      {/* 頂部 Header */}
      <View className="pt-14 px-5 pb-4 flex-row items-center justify-between border-b border-paper-border dark:border-garage-border">
        <View className="flex-row items-center gap-3 flex-1 min-w-0 mr-2">
          <Image
            source={require('../../assets/icon.png')}
            className="w-11 h-11 rounded-xl border border-amber-400/30 shadow-md flex-shrink-0"
            resizeMode="cover"
          />
          <View className="flex-1 min-w-0">
            <Text className="text-[10px] font-mono tracking-[0.25em] text-racing-orange uppercase font-bold" numberOfLines={1}>
              {t('common.telemetryHeader')}
            </Text>
            <Text className="text-2xl font-bold text-metal-900 dark:text-ink-primary tracking-tight mt-0.5" numberOfLines={1}>
              {t('common.cockpitTitle')}
            </Text>
          </View>
        </View>

        {/* 狀態指示燈與資訊入口（語系切換與登出已移入資訊頁） */}
        <View className="flex-row items-center gap-1.5 flex-shrink-0">
          <TouchableOpacity
            onPress={handleStatusBadgePress}
            activeOpacity={0.7}
            accessibilityRole="button"
            className={`flex-row items-center px-2 py-1 rounded-full border ${
              failedSyncItems.length > 0
                ? 'bg-red-500/15 border-red-500/40'
                : syncQueueItems.length > 0
                ? 'bg-cyan-500/15 border-cyan-500/40'
                : serverStatus.isOnline
                ? 'bg-emerald-500/10 border-emerald-500/30'
                : 'bg-red-500/15 border-red-500/40'
            }`}
          >
            <View
              className={`w-1.5 h-1.5 rounded-full mr-1 ${
                failedSyncItems.length > 0
                  ? 'bg-red-500'
                  : syncQueueItems.length > 0
                  ? 'bg-cyan-400'
                  : serverStatus.isOnline
                  ? 'bg-emerald-400'
                  : 'bg-red-500'
              }`}
            />
            <Text
              className={`text-[10px] font-mono font-bold ${
                failedSyncItems.length > 0
                  ? 'text-red-400'
                  : syncQueueItems.length > 0
                  ? 'text-cyan-300'
                  : serverStatus.isOnline
                  ? 'text-emerald-300'
                  : 'text-red-400'
              }`}
            >
              {failedSyncItems.length > 0
                ? `ERR (${failedSyncItems.length})`
                : syncQueueItems.length > 0
                ? `SYNC (${syncQueueItems.length})`
                : serverStatus.isOnline
                ? t('serverStatus.online')
                : t('serverStatus.offline')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={onNavigateToInfo}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={t('info.openInfo')}
            className="h-[31px] w-[31px] rounded-full bg-black/[0.04] dark:bg-white/[0.05] border border-paper-border dark:border-garage-border items-center justify-center"
          >
            <Ionicons name="information-circle-outline" size={15} color={isDark ? '#a1a1aa' : '#52525b'} />
          </TouchableOpacity>
        </View>
      </View>

      {/* 車輛切換橫向選單 (Horizontal Selector) */}
      <View className="mt-5">
        <View className="px-5 mb-3 flex-row items-center justify-between">
          <Text className="text-xs font-mono tracking-wider text-metal-600 dark:text-ink-muted uppercase">
            {t('vehicle.activeFleet', { count: vehicles.length })}
          </Text>
          <TouchableOpacity
            onPress={() => setIsAddVehicleOpen(true)}
            className="flex-row items-center bg-racing-orange/15 px-2.5 py-1 rounded-full border border-racing-orange/30"
          >
            <Ionicons name="add" size={13} color="#ff6b00" />
            <Text className="text-[11px] text-racing-orange font-bold ml-1 font-mono">
              {t('vehicle.addVehicle')}
            </Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
        >
          {vehicles.map((v) => {
            const isSelected = activeVehicle?.id === v.id;
            return (
              <TouchableOpacity
                key={v.id}
                onPress={() => setSelectedVehicleId(v.id)}
                activeOpacity={0.85}
              >
                <DoubleBezelCard
                  className={`w-64 ${
                    isSelected
                      ? 'border-2 border-racing-orange shadow-lg shadow-racing-orange/40'
                      : 'border-paper-border dark:border-garage-border opacity-75'
                  }`}
                  innerClassName={isSelected ? 'bg-paper-card dark:bg-garage-card border-racing-orange/30' : 'bg-paper-card dark:bg-garage-card'}
                >
                  <View className="h-28 w-full rounded-lg overflow-hidden bg-metal-100 dark:bg-garage-bg mb-3 relative">
                    {v.cover_url ? (
                      <Image
                        source={{ uri: v.cover_url }}
                        className="w-full h-full"
                        resizeMode="cover"
                      />
                    ) : (
                      <View className="w-full h-full items-center justify-center bg-black/[0.04] dark:bg-white/[0.05]">
                        <Ionicons name="car-sport-outline" size={40} color="#71717a" />
                      </View>
                    )}

                    {/* 選擇中指示徽章 (Active Badge) */}
                    {isSelected && (
                      <View className="absolute top-2 left-2 bg-racing-orange px-2 py-0.5 rounded flex-row items-center gap-1 shadow-md shadow-black">
                        <View className="w-1.5 h-1.5 rounded-full bg-black" />
                        <Text className="text-[10px] font-mono font-black text-black tracking-wider">
                          ACTIVE
                        </Text>
                      </View>
                    )}

                    <View className="absolute top-2 right-2 bg-black/70 px-2 py-0.5 rounded border border-garage-border">
                      <Text className="text-[10px] font-mono text-metal-300">
                        {v.year ? `${v.year}` : 'N/A'}
                      </Text>
                    </View>
                  </View>

                  <View className="flex-row items-center justify-between">
                    <Text
                      className={`font-bold text-base tracking-tight flex-1 mr-2 ${
                        isSelected ? 'text-racing-orange' : 'text-metal-900 dark:text-ink-primary'
                      }`}
                      numberOfLines={1}
                    >
                      {v.brand} {v.model}
                    </Text>
                    <View className="flex-row items-center gap-1.5">
                      <TouchableOpacity
                        onPress={(e) => {
                          e.stopPropagation();
                          setSelectedVehicleId(v.id);
                          setIsEditVehicleOpen(true);
                        }}
                        className="flex-row items-center bg-black/[0.05] dark:bg-white/10 px-2 py-0.5 rounded-full border border-black/10 dark:border-garage-borderHighlight"
                        activeOpacity={0.7}
                      >
                        <Ionicons name="pencil-outline" size={10} color={isDark ? '#ffffff' : '#18181b'} />
                        <Text className="text-[10px] font-mono text-metal-900 dark:text-ink-primary ml-1">
                          {t('common.actions.edit')}
                        </Text>
                      </TouchableOpacity>
                      {isSelected && (
                        <Ionicons name="checkmark-circle" size={16} color="#FF5500" />
                      )}
                    </View>
                  </View>

                  <View className="flex-row items-center justify-between mt-2 pt-2 border-t border-paper-border dark:border-garage-border">
                    <Text className="text-[11px] text-metal-600 dark:text-ink-muted font-mono">ODOMETER</Text>
                    <Text className="text-xs font-mono font-semibold text-metal-900 dark:text-ink-primary">
                      {v.current_mileage.toLocaleString()} KM
                    </Text>
                  </View>
                </DoubleBezelCard>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* 車輛主資訊區塊 */}
      {activeVehicle && (
        <View className="px-5 mt-5">
          {/* 車輛抬頭識別列 (Vehicle Header Bar) */}
          <View className="flex-row items-center justify-between gap-3 mb-3.5">
            {/* 左側：ACTIVE COCKPIT、車種/車牌 Badges、車輛型號 */}
            <View className="flex-1 pr-2">
              <View className="flex-row flex-wrap items-center gap-1.5 mb-1">
                <Text className="text-[11px] font-mono tracking-wider text-metal-600 dark:text-ink-muted uppercase font-semibold">
                  ACTIVE COCKPIT
                </Text>
                {/* 車型 Badge */}
                <View className="bg-metal-200/90 dark:bg-garage-elevated/90 border border-black/10 dark:border-garage-border px-1.5 py-0.5 rounded flex-row items-center gap-1">
                  <Ionicons
                    name={
                      activeVehicle.vehicle_type === 'motorcycle'
                        ? 'bicycle'
                        : activeVehicle.vehicle_type === 'other'
                        ? 'grid'
                        : 'car-sport'
                    }
                    size={11}
                    color="#ff4d00"
                  />
                  <Text className="text-[9px] font-mono font-bold text-racing-orange uppercase">
                    {activeVehicle.vehicle_type || 'car'}
                  </Text>
                </View>
                {/* 車牌 Badge */}
                {activeVehicle.license_plate && (
                  <View className="bg-black/[0.05] dark:bg-white/10 border border-black/10 dark:border-garage-borderHighlight px-1.5 py-0.5 rounded">
                    <Text className="text-[10px] font-mono font-bold text-metal-900 dark:text-ink-primary tracking-wider">
                      {activeVehicle.license_plate}
                    </Text>
                  </View>
                )}
              </View>
              <Text className="text-[11px] font-mono text-metal-600 dark:text-ink-muted" numberOfLines={1}>
                {activeVehicle.brand} {activeVehicle.model}
                {activeVehicle.engine_displacement_cc ? ` · ${activeVehicle.engine_displacement_cc} c.c.` : ''}
                {activeVehicle.fuel_type ? ` · ${activeVehicle.fuel_type}` : ''}
              </Text>
            </View>
          </View>

          {/* 全域常駐快捷發送列 (Quick Action Deck - Visual Density 6) */}
          <View className="mb-4 bg-paper-card/70 dark:bg-garage-card/70 p-2 rounded-xl border border-paper-border dark:border-garage-border">
            <View className="flex-row gap-1.5">
              <TouchableOpacity
                onPress={() => setIsAddRefuelOpen(true)}
                className="flex-1 bg-racing-blue/15 border border-racing-blue/30 py-1.5 rounded-lg items-center"
                activeOpacity={0.75}
              >
                <Ionicons name="water" size={14} color="#007aff" />
                <Text className="text-metal-900 dark:text-ink-primary font-mono font-bold text-[10px] mt-0.5">
                  {t('common.quickActions.addRefuel')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => handleOpenAddMaintenance('maintenance')}
                className="flex-1 bg-racing-orange/15 border border-racing-orange/30 py-1.5 rounded-lg items-center"
                activeOpacity={0.75}
              >
                <Ionicons name="construct" size={14} color="#ff6b00" />
                <Text className="text-metal-900 dark:text-ink-primary font-mono font-bold text-[10px] mt-0.5">
                  {t('common.quickActions.addMaintenance')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => handleOpenAddMaintenance('repair')}
                className="flex-1 bg-racing-red/15 border border-racing-red/30 py-1.5 rounded-lg items-center"
                activeOpacity={0.75}
              >
                <Ionicons name="build" size={14} color="#ef4444" />
                <Text className="text-metal-900 dark:text-ink-primary font-mono font-bold text-[10px] mt-0.5">
                  {t('common.quickActions.addRepair')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setIsAddModOpen(true)}
                className="flex-1 bg-purple-500/15 border border-purple-500/30 py-1.5 rounded-lg items-center"
                activeOpacity={0.75}
              >
                <MaterialCommunityIcons name="car-wrench" size={14} color="#c084fc" />
                <Text className="text-metal-900 dark:text-ink-primary font-mono font-bold text-[10px] mt-0.5">
                  {t('common.quickActions.addModification')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setIsAddReminderOpen(true)}
                className="flex-1 bg-racing-amber/15 border border-racing-amber/30 py-1.5 rounded-lg items-center"
                activeOpacity={0.75}
              >
                <Ionicons name="pulse" size={14} color="#f59e0b" />
                <Text className="text-metal-900 dark:text-ink-primary font-mono font-bold text-[10px] mt-0.5">
                  {t('common.quickActions.addReminder')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* 車輛座艙 6 大分頁導航 (Vehicle Hub Tabs - Visual Density 6) */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="bg-metal-100 dark:bg-garage-bg p-1 rounded-xl border border-paper-border dark:border-garage-border mb-4"
            contentContainerStyle={{ gap: 4, flexGrow: 1 }}
          >
            {/* Tab 1: 總覽 Overview */}
            <TouchableOpacity
              onPress={() => setActiveTab('overview')}
              className={`px-3 py-1.5 rounded-lg items-center justify-center ${
                activeTab === 'overview' ? 'bg-racing-orange/20 border border-racing-orange/40' : ''
              }`}
            >
              <Text
                className={`text-[11px] font-mono font-bold ${
                  activeTab === 'overview' ? 'text-racing-orange' : 'text-metal-600 dark:text-ink-muted'
                }`}
              >
                {t('common.tabs.overview')}
              </Text>
            </TouchableOpacity>

            {/* Tab 2: 歷程 Records */}
            <TouchableOpacity
              onPress={() => setActiveTab('records')}
              className={`px-3 py-1.5 rounded-lg items-center justify-center ${
                activeTab === 'records' ? 'bg-racing-blue/20 border border-racing-blue/40' : ''
              }`}
            >
              <Text
                className={`text-[11px] font-mono font-bold ${
                  activeTab === 'records' ? 'text-racing-blue' : 'text-metal-600 dark:text-ink-muted'
                }`}
              >
                {t('common.tabs.records', { count: refuels.length + maintenanceRecords.length })}
              </Text>
            </TouchableOpacity>

            {/* Tab 3: 改裝 Modifications */}
            <TouchableOpacity
              onPress={() => setActiveTab('modifications')}
              className={`px-3 py-1.5 rounded-lg items-center justify-center ${
                activeTab === 'modifications' ? 'bg-purple-500/20 border border-purple-500/40' : ''
              }`}
            >
              <Text
                className={`text-[11px] font-mono font-bold ${
                  activeTab === 'modifications' ? 'text-purple-300' : 'text-metal-600 dark:text-ink-muted'
                }`}
              >
                {t('common.tabs.modifications', { count: modifications.length })}
              </Text>
            </TouchableOpacity>

            {/* Tab 4: 媒體 Photos */}
            <TouchableOpacity
              onPress={() => setActiveTab('photos')}
              className={`px-3 py-1.5 rounded-lg items-center justify-center ${
                activeTab === 'photos' ? 'bg-amber-500/20 border border-amber-500/40' : ''
              }`}
            >
              <Text
                className={`text-[11px] font-mono font-bold ${
                  activeTab === 'photos' ? 'text-amber-300' : 'text-metal-600 dark:text-ink-muted'
                }`}
              >
                {t('common.tabs.photos', { count: vehiclePhotos.length })}
              </Text>
            </TouchableOpacity>

            {/* Tab 5: 分析 Analytics */}
            <TouchableOpacity
              onPress={() => setActiveTab('analytics')}
              className={`px-3 py-1.5 rounded-lg items-center justify-center ${
                activeTab === 'analytics' ? 'bg-emerald-500/20 border border-emerald-500/40' : ''
              }`}
            >
              <Text
                className={`text-[11px] font-mono font-bold ${
                  activeTab === 'analytics' ? 'text-emerald-400' : 'text-metal-600 dark:text-ink-muted'
                }`}
              >
                {t('common.tabs.analytics')}
              </Text>
            </TouchableOpacity>

            {/* Tab 6: 提醒 Reminders */}
            <TouchableOpacity
              onPress={() => setActiveTab('reminders')}
              className={`px-3 py-1.5 rounded-lg items-center justify-center ${
                activeTab === 'reminders' ? 'bg-racing-amber/20 border border-racing-amber/40' : ''
              }`}
            >
              <Text
                className={`text-[11px] font-mono font-bold ${
                  activeTab === 'reminders' ? 'text-racing-amber' : 'text-metal-600 dark:text-ink-muted'
                }`}
              >
                {t('common.tabs.reminders', { count: reminders.length })}
              </Text>
            </TouchableOpacity>
          </ScrollView>

          {/* 6 大分頁內容渲染區塊 */}
          {activeTab === 'overview' && (
            <OverviewTab
              vehicle={activeVehicle}
              costStats={costStats}
              averageCostPerKm={averageCostPerKm}
              ownershipCostPerKm={ownershipCostPerKm}
              fuelStats={fuelStats}
              modificationsCount={modifications.length}
              onNavigateToAnalytics={() => setActiveTab('analytics')}
              onNavigateToTimeline={() => onNavigateToTimeline(activeVehicle.id)}
            />
          )}

          {activeTab === 'records' && (
            <RecordsTab
              refuels={refuels}
              maintenanceRecords={maintenanceRecords}
              onAddRefuel={() => setIsAddRefuelOpen(true)}
              onAddMaintenance={() => handleOpenAddMaintenance('maintenance')}
              onAddRepair={() => handleOpenAddMaintenance('repair')}
              onEditRefuel={(r) => setEditingRefuel(r)}
              onDeleteRefuel={handleDeleteRefuel}
              onEditMaintenance={(m) => setEditingMaintenance(m)}
              onDeleteMaintenance={handleDeleteMaintenance}
              onPreviewImages={(imgs) => setViewerImages(imgs)}
            />
          )}

          {activeTab === 'modifications' && (
            <ModificationsTab
              modifications={modifications}
              onAddModification={() => setIsAddModOpen(true)}
              onEditModification={(m) => setEditingMod(m)}
              onDeleteModification={handleDeleteMod}
              onNavigateToModDetail={onNavigateToModDetail}
            />
          )}

          {activeTab === 'photos' && (
            <PhotosHubTab
              vehiclePhotos={vehiclePhotos}
              maintenanceRecords={maintenanceRecords}
              modifications={modifications}
              onOpenVehicleGallery={() => setIsGalleryOpen(true)}
              onPreviewImages={(imgs) => setViewerImages(imgs)}
              onNavigateToModDetail={onNavigateToModDetail}
            />
          )}

          {activeTab === 'analytics' && (
            <AnalyticsTab vehicleId={activeVehicle.id} />
          )}

          {activeTab === 'reminders' && (
            <RemindersTab
              vehicle={activeVehicle}
              reminderEvals={reminderEvals}
              alertCounts={alertCounts}
              recurringStatuses={recurringStatuses}
              onAddReminder={() => setIsAddReminderOpen(true)}
              onAddRecurringExpense={() => setIsAddRecurringOpen(true)}
              onCompleteReminder={handleCompleteReminder}
              onDeleteReminder={handleDeleteReminder}
              onEditRecurring={handleEditRecurring}
              onDeleteRecurring={handleDeleteRecurring}
            />
          )}
        </View>
      )}

      {/* 業務 CRUD 模態窗群組 (保留既有 10 大 Modal 原生結構與生命週期) */}
      <AddVehicleModal
        visible={isAddVehicleOpen}
        onClose={() => setIsAddVehicleOpen(false)}
        onCreated={(newId) => setSelectedVehicleId(newId)}
      />

      {activeVehicle && (
        <>
          <EditVehicleModal
            visible={isEditVehicleOpen}
            vehicle={activeVehicle}
            onClose={() => setIsEditVehicleOpen(false)}
            onDelete={handleDeleteVehicle}
          />

          <AddRefuelModal
            visible={isAddRefuelOpen}
            vehicleId={activeVehicle.id}
            currentVehicleMileage={activeVehicle.current_mileage}
            vehicleFuelType={activeVehicle.fuel_type}
            onClose={() => setIsAddRefuelOpen(false)}
          />

          <AddMaintenanceModal
            visible={isAddMaintenanceOpen}
            vehicleId={activeVehicle.id}
            currentVehicleMileage={activeVehicle.current_mileage}
            initialRecordType={initialMaintType}
            onClose={() => setIsAddMaintenanceOpen(false)}
          />

          <AddReminderModal
            visible={isAddReminderOpen}
            vehicleId={activeVehicle.id}
            currentVehicleMileage={activeVehicle.current_mileage}
            onClose={() => setIsAddReminderOpen(false)}
          />

          <AddRecurringExpenseModal
            visible={isAddRecurringOpen}
            vehicle={activeVehicle}
            onClose={() => setIsAddRecurringOpen(false)}
          />

          <EditRecurringExpenseModal
            visible={!!editingRecurring}
            record={editingRecurring}
            onClose={() => setEditingRecurring(null)}
          />

          <AddModificationModal
            visible={isAddModOpen}
            vehicleId={activeVehicle.id}
            currentVehicleMileage={activeVehicle.current_mileage}
            onClose={() => setIsAddModOpen(false)}
          />

          <EditModificationModal
            visible={!!editingMod}
            modification={editingMod}
            onClose={() => setEditingMod(null)}
          />

          <EditRefuelModal
            visible={!!editingRefuel}
            record={editingRefuel}
            onClose={() => setEditingRefuel(null)}
          />

          <EditMaintenanceModal
            visible={!!editingMaintenance}
            record={editingMaintenance}
            onClose={() => setEditingMaintenance(null)}
          />

          {/* 車輛專屬相簿管理 Modal */}
          <VehiclePhotoGalleryModal
            visible={isGalleryOpen}
            onClose={() => setIsGalleryOpen(false)}
            vehicleId={activeVehicle.id}
            vehicleName={`${activeVehicle.brand} ${activeVehicle.model}`}
          />

          {/* 全螢幕大圖檢視 Modal */}
          {viewerImages && (
            <ImageViewerModal
              visible={!!viewerImages}
              onClose={() => setViewerImages(null)}
              images={viewerImages}
            />
          )}
        </>
      )}
    </ScrollView>
  );
};
