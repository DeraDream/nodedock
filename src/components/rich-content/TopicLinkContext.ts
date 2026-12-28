import { createContext } from 'react';

export interface TopicLinkContextValue {
  topicId: number;
  jumpToFloor: (floor: number) => void;
}

export const TopicLinkContext = createContext<TopicLinkContextValue | null>(null);
