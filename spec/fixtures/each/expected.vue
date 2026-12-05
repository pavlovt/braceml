<ul>
  <li v-for="(user, i) in users" :key="user.id" :class="{ active: user.selected }">{{ i + 1 }}. {{ user.name }}</li>
  <li v-if="!(typeof users === 'number' ? users : Object(users).length ?? Object(users).size ?? Object.keys(Object(users)).length)">Empty</li>
</ul>
