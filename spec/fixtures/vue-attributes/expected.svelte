<div {...o} :style="s" style:color="red"></div>
<div :class="c" class:on={x}></div>
<div class="a" :class="c" class:on={x}></div>
<div :style="s" style="color: red" style:top="0"></div>
<div {...a} {...b}></div>
<div {...a} title="x" {...b} :id="y"></div>
<div {...a} {...b} class="k" :class="c" style="color: red" :style="s" style:top="0"></div>
<div {...a} v-if="ok" v-show="s" {...b}></div>
