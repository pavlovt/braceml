<script lang="ts">
  let likes = $state(0);
</script>

<template lang="braceml">
  button.like onclick={() => likes++} '♥ {likes}'
</template>
