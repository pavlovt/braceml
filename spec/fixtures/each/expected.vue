<ul>
  <li v-for="(user, i) in users" :key="user.id" :class="{ active: user.selected }">{{ i + 1 }}. {{ user.name }}</li>
  <li v-if="!(typeof users === 'number' ? users : users?.length ?? users?.size ?? Object.keys(users ?? {}).length)">Empty</li>
</ul>
