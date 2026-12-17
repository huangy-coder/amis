import React = require('react');
import NotFound from '../src/components/404';
import {render, cleanup} from '@testing-library/react';

afterEach(cleanup);

test('Components:404 default View', () => {
  const component = render(<NotFound />);
  let tree = component.container.firstElementChild;

  expect(tree).toMatchSnapshot();
});

test('Components:404 Custom code & messages', () => {
  const component = render(
    <NotFound code={500} description="Internal Error" />
  );
  let tree = component.container.firstElementChild;

  expect(tree).toMatchSnapshot();
});
