import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import { HomeListActionButton } from '@/components/HomeListActionButton';
import type { NodeSortMode } from '@/store/nodeSortPrefs';

interface HomeListController {
  scrollY: SharedValue<number>;
  refreshing: boolean;
  onPress: () => void;
  nodeName?: string;
  onSortChange?: (mode: NodeSortMode) => void;
}

type RegisterController = (controller: HomeListController) => () => void;
const HomeListActionContext = createContext<RegisterController | null>(null);

/** Keep one fixed overlay outside the horizontal pager, controlled only by its active feed. */
export function HomeListActionProvider({ children }: { children: React.ReactNode }) {
  const [active, setActive] = useState<(HomeListController & { owner: symbol }) | null>(null);
  const register = useCallback<RegisterController>((controller) => {
    const owner = Symbol('home-list-controller');
    setActive({ ...controller, owner });
    return () => {
      // A previous page's cleanup must not unregister a newer active page.
      setActive((current) => (current?.owner === owner ? null : current));
    };
  }, []);

  return (
    <HomeListActionContext.Provider value={register}>
      <View style={styles.container}>
        {children}
        {active ? (
          <HomeListActionButton
            scrollY={active.scrollY}
            refreshing={active.refreshing}
            onPress={active.onPress}
            nodeName={active.nodeName}
            onSortChange={active.onSortChange}
          />
        ) : null}
      </View>
    </HomeListActionContext.Provider>
  );
}

export function useHomeListActionController({
  enabled,
  scrollY,
  refreshing,
  onPress,
  nodeName,
  onSortChange,
}: HomeListController & { enabled: boolean }) {
  const register = useContext(HomeListActionContext);
  useEffect(() => {
    if (!enabled || !register) return;
    return register({ scrollY, refreshing, onPress, nodeName, onSortChange });
  }, [enabled, register, scrollY, refreshing, onPress, nodeName, onSortChange]);
}

const styles = StyleSheet.create({ container: { flex: 1 } });
