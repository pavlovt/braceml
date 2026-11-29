const KEY = 'braceml-todos';

export interface Todo {
  id: string;
  text: string;
  done: boolean;
}

export const filters = ['all', 'active', 'done'];

export function matches(todo: Todo, filter: string): boolean {
  if (filter === 'active') return !todo.done;
  if (filter === 'done') return todo.done;
  return true;
}

export function loadTodos(): Todo[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]');
  } catch {
    return [];
  }
}

export function saveTodos(todos: Todo[]): void {
  localStorage.setItem(KEY, JSON.stringify(todos));
}

export const tip = new Promise<string>((resolve) => {
  setTimeout(() => resolve('Tip: this page is written in BraceML.'), 500);
});
