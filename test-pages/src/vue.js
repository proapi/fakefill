import { createApp, h, ref, vModelCheckbox, vModelSelect, vModelText, withDirectives } from 'vue';

createApp({
  setup() {
    const s = { firstName: ref(''), email: ref(''), plan: ref(''), agree: ref(false), bio: ref('') };
    const model = (key) => ({ 'onUpdate:modelValue': (v) => (s[key].value = v) });
    const label = (text, el) => h('label', null, [text + ' ', el]);
    return () =>
      h('form', { id: 'vf', onSubmit: (e) => e.preventDefault() }, [
        label('First name', withDirectives(h('input', { name: 'firstName', ...model('firstName') }), [[vModelText, s.firstName.value]])),
        label('Email', withDirectives(h('input', { type: 'email', name: 'email', ...model('email') }), [[vModelText, s.email.value]])),
        label(
          'Plan',
          withDirectives(
            h('select', { name: 'plan', ...model('plan') }, [
              h('option', { value: '' }, 'Choose…'),
              h('option', { value: 'free' }, 'Free'),
              h('option', { value: 'pro' }, 'Pro'),
            ]),
            [[vModelSelect, s.plan.value]],
          ),
        ),
        h('label', null, [
          withDirectives(h('input', { type: 'checkbox', name: 'agree', required: true, ...model('agree') }), [[vModelCheckbox, s.agree.value]]),
          ' I agree',
        ]),
        label('Bio', withDirectives(h('textarea', { name: 'bio', ...model('bio') }), [[vModelText, s.bio.value]])),
        h('pre', { id: 'state' }, JSON.stringify(Object.fromEntries(Object.entries(s).map(([k, r]) => [k, r.value])))),
      ]);
  },
}).mount('#app');
