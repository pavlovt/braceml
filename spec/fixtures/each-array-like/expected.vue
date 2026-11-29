<Skeleton v-for="($item, i) in Array.from({ length: 3 })" :row="i" />
<span v-for="(_, i) in Array.from({ length: n })">{{ i }}</span>
<hr v-for="$item in items">
