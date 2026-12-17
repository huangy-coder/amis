const React = require('react');

exports['default'] = React.forwardRef(({className, ...props}, ref) =>
  React.createElement('icon-mock', {ref, classname: className, ...props})
);
