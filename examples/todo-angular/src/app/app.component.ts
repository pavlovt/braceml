import { Component, computed, effect, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TodoItemComponent } from './todo-item.component';
import { filters, loadTodos, matches, saveTodos } from './todos';
import type { Filter, Todo } from './todos';

@Component({
  selector: 'app-root',
  imports: [FormsModule, NgTemplateOutlet, TodoItemComponent],
  templateUrl: './app.component.html',
})
export class AppComponent {
  readonly filters = filters;
  readonly todos = signal<Todo[]>(loadTodos());
  readonly filter = signal<Filter>('all');
  readonly text = signal('');

  readonly visible = computed(() => this.todos().filter((todo) => matches(todo, this.filter())));
  readonly remaining = computed(() => this.todos().filter((todo) => !todo.done).length);

  constructor() {
    effect(() => saveTodos(this.todos()));
  }

  add(): void {
    const text = this.text().trim();
    if (!text) return;
    this.todos.update((todos) => [...todos, { id: crypto.randomUUID(), text, done: false }]);
    this.text.set('');
  }

  toggle(id: string): void {
    this.todos.update((todos) => todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  }

  remove(id: string): void {
    this.todos.update((todos) => todos.filter((t) => t.id !== id));
  }

  clearDone(): void {
    this.todos.update((todos) => todos.filter((t) => !t.done));
  }
}
