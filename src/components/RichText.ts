import { defineComponent, h } from 'vue'

/** Text with **bold** runs, rendered as <strong> without any HTML from the string. */
export default defineComponent({
    name: 'RichText',
    props: { text: { type: String, required: true } },
    setup: (props) => () => props.text.split('**').map((part, i) => (i % 2 ? h('strong', part) : part)),
})
