import { useState } from 'react';
import { braceml } from '@braceml/react';

export default function ReactCounter({ start = 0 }) {
  const [count, setCount] = useState(start);
  return braceml`
    .island.react {
      h2 'React'
      button onclick={() => setCount(count + 1)} 'Clicked {count} times'
    }
  `;
}
