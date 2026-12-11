import type { WidgetConfigurationEnum, WidgetTimelineEntry } from 'expo-widgets';

export interface WidgetHotTopic {
  id: number;
  title: string;
  nodeName?: string;
  nodeTitle: string;
  replies: number;
  username: string;
}

export interface HotTopicsWidgetProps {
  topics: WidgetHotTopic[];
  updatedAt: string;
}

export interface HotTopicsWidgetHandle {
  updateSnapshot: (props: HotTopicsWidgetProps) => void;
  reload: () => void;
}

export const HOT_TOPICS_WIDGET_NAME = 'HotTopicsWidget';

export const INITIAL_HOT_TOPICS_WIDGET_PROPS: HotTopicsWidgetProps = {
  topics: [],
  updatedAt: '',
};

export interface WidgetNodeTopic {
  id: number;
  title: string;
  replies: number;
  username: string;
}

export interface WidgetNodeBucket {
  nodeName: string;
  nodeTitle: string;
  topics: WidgetNodeTopic[];
  updatedAt: string;
  syncedAt?: number;
}

export interface NodeTopicsWidgetConfiguration {
  node?: string;
}

export interface NodeTopicsWidgetProps {
  defaultNodeName: string;
  nodesByName: Record<string, WidgetNodeBucket>;
  nodeTitles: Record<string, string>;
}

export interface NodeTopicsWidgetHandle {
  updateSnapshot: (props: NodeTopicsWidgetProps) => void;
  reload: () => void;
  setConfigurationParameterEnum: (
    parameterName: keyof NodeTopicsWidgetConfiguration & string,
    options?: WidgetConfigurationEnum[],
  ) => void;
}

export const NODE_TOPICS_WIDGET_NAME = 'NodeTopicsWidget';
export const DEFAULT_WIDGET_NODE_NAME = 'daily';

export const DEFAULT_WIDGET_NODES: readonly { name: string; value: string }[] = [
  { name: '日常', value: 'daily' },
  { name: '技术', value: 'tech' },
  { name: '情报', value: 'info' },
  { name: '测评', value: 'review' },
  { name: '交易', value: 'trade' },
  { name: '拼车', value: 'carpool' },
  { name: 'Dev', value: 'dev' },
  { name: '推荐阅读', value: 'award' },
  { name: '推广', value: 'promotion' },
  { name: '生活', value: 'life' },
  { name: '贴图', value: 'photo-share' },
  { name: '内版', value: 'inside' },
];

export const INITIAL_NODE_TOPICS_WIDGET_PROPS: NodeTopicsWidgetProps = {
  defaultNodeName: DEFAULT_WIDGET_NODE_NAME,
  nodesByName: {},
  nodeTitles: Object.fromEntries(DEFAULT_WIDGET_NODES.map((item) => [item.value, item.name])),
};

export type CheckinWidgetStatus = 'checked_in' | 'not_checked_in' | 'logged_out';

export interface WidgetBalance {
  gold: number;
  silver: number;
  bronze: number;
}

export interface DailyCheckinWidgetProps {
  status: CheckinWidgetStatus;
  streakDays?: number;
  amount?: number;
  balance?: WidgetBalance;
  avatarUri?: string;
  updatedAt: string;
}

export interface DailyCheckinWidgetHandle {
  updateSnapshot: (props: DailyCheckinWidgetProps) => void;
  updateTimeline: (entries: WidgetTimelineEntry<DailyCheckinWidgetProps>[]) => void;
  reload: () => void;
}

export const DAILY_CHECKIN_WIDGET_NAME = 'DailyCheckinWidget';
export const WIDGET_HOME_URL = 'nodedock://';
export const WIDGET_CHECKIN_URL = 'nodedock://?checkin=1';

export const INITIAL_DAILY_CHECKIN_WIDGET_PROPS: DailyCheckinWidgetProps = {
  status: 'logged_out',
  updatedAt: '',
};
