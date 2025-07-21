/**
 * Jest Test Sequencer
 * 
 * @fileoverview Custom test sequencer to run unit tests before integration tests
 */

const Sequencer = require('@jest/test-sequencer').default;

class CustomSequencer extends Sequencer {
  sort(tests) {
    const unitTests = [];
    const integrationTests = [];
    const otherTests = [];

    tests.forEach(test => {
      if (test.path.includes('/unit/')) {
        unitTests.push(test);
      } else if (test.path.includes('/integration/')) {
        integrationTests.push(test);
      } else {
        otherTests.push(test);
      }
    });

    // Sort each category alphabetically
    const sortAlphabetically = (a, b) => a.path.localeCompare(b.path);
    
    unitTests.sort(sortAlphabetically);
    integrationTests.sort(sortAlphabetically);
    otherTests.sort(sortAlphabetically);

    // Return in order: unit tests, other tests, integration tests
    return [...unitTests, ...otherTests, ...integrationTests];
  }
}

module.exports = CustomSequencer;
