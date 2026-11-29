<button :class='on ? "blue" : "white"'>Save</button>
<button class="tab" :class='tabClass(tab === "design")'>Design</button>
<p class="note" :class='`a ${x ? "b" : "c"}`'>Text</p>
