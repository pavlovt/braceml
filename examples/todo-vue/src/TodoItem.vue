<script setup>
defineProps({ todo: { type: Object, required: true } });
defineEmits(['toggle', 'delete']);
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
