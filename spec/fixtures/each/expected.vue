<ul>
  <li v-for="(user, i) in users" :key="user.id" :class="{ active: user.selected }">{{ i + 1 }}. {{ user.name }}</li>
  <li v-if="!users?.length">Empty</li>
</ul>
