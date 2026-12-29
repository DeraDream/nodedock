import React from 'react';

import SearchScreen from './(drawer)/(tabs)/(search)/search';

// A separate stack entry keeps the originating topic mounted while searching selected text.
export default function SelectionSearchScreen() {
  return <SearchScreen selectionSearch />;
}
