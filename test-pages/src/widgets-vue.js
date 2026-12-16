import { createApp, h, ref, computed } from 'vue';
import { createVuetify } from 'vuetify';
import { VSelect } from 'vuetify/components/VSelect';
import { VAutocomplete } from 'vuetify/components/VAutocomplete';
import { VTextField } from 'vuetify/components/VTextField';
import { VApp } from 'vuetify/components/VApp';
import { VMain } from 'vuetify/components/VMain';
import 'vuetify/styles';

const App = {
  setup() {
    const fruit = ref(null);
    const color = ref(null);
    const name = ref('');
    const days = ref([]);
    const drink = ref(null);
    const state = computed(() => JSON.stringify({ fruit: fruit.value, color: color.value, name: name.value, days: days.value, drink: drink.value }));
    return () => h(VApp, null, () => h(VMain, null, () => h('form', { id: 'vf', style: 'max-width: 420px; padding: 16px', onSubmit: (e) => e.preventDefault() }, [
      h(VSelect, { id: 'fruit', name: 'fruit', label: 'Fruit (can’t be cleared)', items: ['Apple', 'Banana', 'Cherry'], modelValue: fruit.value, 'onUpdate:modelValue': (v) => (fruit.value = v) }),
      h(VAutocomplete, { id: 'color', name: 'color', label: 'Color', items: ['Red', 'Green', 'Blue'], modelValue: color.value, 'onUpdate:modelValue': (v) => (color.value = v) }),
      h(VSelect, { id: 'days', name: 'days', label: 'Days', multiple: true, items: ['Mon', 'Tue', 'Wed', 'Thu'], modelValue: days.value, 'onUpdate:modelValue': (v) => (days.value = v) }),
      h(VSelect, { id: 'drink', name: 'drink', label: 'Drink', clearable: true, items: ['Tea', 'Coffee', 'Water'], modelValue: drink.value, 'onUpdate:modelValue': (v) => (drink.value = v) }),
      h(VTextField, { id: 'vname', name: 'name', label: 'Name', modelValue: name.value, 'onUpdate:modelValue': (v) => (name.value = v) }),
      h('pre', { id: 'state' }, state.value),
    ])));
  },
};

createApp(App).use(createVuetify()).mount('#root');
