<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue';
import TodoItem from './TodoItem.vue';
import { filters, loadTodos, matches, saveTodos } from './todos';

const todos = ref(loadTodos());
const filter = ref('all');
const text = ref('');

watchEffect(() => saveTodos(todos.value));

const visible = computed(() => todos.value.filter((todo) => matches(todo, filter.value)));
const remaining = computed(() => todos.value.filter((todo) => !todo.done).length);

function add(e: Event) {
  e.preventDefault();
  const trimmed = text.value.trim();
  if (!trimmed) return;
  todos.value.push({ id: crypto.randomUUID(), text: trimmed, done: false });
  text.value = '';
}
function toggle(id: string) {
  const todo = todos.value.find((t) => t.id === id);
  if (todo) todo.done = !todo.done;
}
function remove(id: string) {
  todos.value = todos.value.filter((t) => t.id !== id);
}
function clearDone() {
  todos.value = todos.value.filter((t) => !t.done);
}
</script>

<template lang="braceml">
  main.app {
    h1 'Todos'

    form.new-todo onsubmit={add} {
      input(
        bind:value={text}
        placeholder="What needs doing?"
        aria-label="New todo"
      )
      button type=submit disabled={!text.trim()} 'Add'
    }

    ul.todos {
      each visible as todo (todo.id) {
        TodoItem todo={todo} ontoggle={toggle} ondelete={remove} {
          snippet label(todo) {
            span '{todo.text}'
          }
        }
      } else {
        li.todo 'Nothing here'
      }
    }

    .toolbar {
      span '{remaining} left'
      .filters {
        each filters as name (name) {
          button type=button class:selected={name === filter} onclick={() => filter = name} '{name}'
        }
      }
      if remaining < todos.length {
        button type=button onclick={clearDone} 'Clear done'
      }
    }
  }
</template>
