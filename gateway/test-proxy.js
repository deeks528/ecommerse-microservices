// Test script to verify proxy behavior
import axios from 'axios';

const testRegister = async () => {
  try {
    console.log('Testing registration through gateway...');
    const response = await axios.post('http://localhost:5000/api/auth/register', {
      email: 'test@example.com',
      password: 'password123',
      fullName: 'Test User',
      role: 'BUYER'
    }, {
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json'
      }
    });
    console.log('Success:', response.data);
  } catch (error) {
    console.error('Error:', error.response?.data || error.message);
    if (error.code === 'ECONNABORTED') {
      console.error('Request timed out');
    }
  }
};

testRegister();

