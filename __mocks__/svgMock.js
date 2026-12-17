const React = require('react');

module.exports = React.forwardRef(({className, ...props}, ref) =>
  React.createElement('icon-mock', {ref, classname: className, ...props})
);
