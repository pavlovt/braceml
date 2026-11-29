<script lang="ts">
  let { start = 0 }: { start?: number } = $props();
  let count = $state(start);
</script>

<template lang="braceml">
  .island.svelte {
    h2 'Svelte'
    button onclick={() => count++} 'Clicked {count} times'
  }
</template>
