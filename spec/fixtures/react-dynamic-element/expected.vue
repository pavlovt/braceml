<component class="card" :is="tag">Title</component>
<ul>
  <li v-for="item in items" :key="item.id">
    <component :is="item.tag" v-bind="item.props">
      <span>{{ item.name }}</span>
    </component>
  </li>
</ul>
