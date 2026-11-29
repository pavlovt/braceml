<script setup lang="ts">
import type { Todo } from './todos';

defineProps<{ todo: Todo }>();
defineEmits<{ toggle: [id: string]; delete: [id: string] }>();
defineSlots<{ label(props: { todo: Todo }): unknown }>();
</script>

<template lang="braceml">
  li.todo class:done={todo.done} {
    label {
      input type=checkbox checked={todo.done} onchange={() => $emit('toggle', todo.id)}
      ' '
      @render label(todo)
    }
    button aria-label="Delete {todo.text}" onclick={() => $emit('delete', todo.id)} 'Delete'
  }
</template>
