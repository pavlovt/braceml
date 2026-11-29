<script setup lang="ts">
import { ref } from 'vue';

const props = defineProps<{ start?: number }>();
const count = ref(props.start ?? 0);
</script>

<template lang="braceml">
  .island.vue {
    h2 'Vue'
    button onclick={() => count++} 'Clicked {count} times'
  }
</template>
