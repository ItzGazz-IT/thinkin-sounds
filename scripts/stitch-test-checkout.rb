require 'net/http'
require 'json'
require 'io/console'
require 'securerandom'

ORIGIN = 'https://express.stitch.money'

def prompt(label, secret: false)
  print label
  $stdout.flush
  value = secret ? STDIN.noecho(&:gets) : STDIN.gets
  puts if secret
  raise ArgumentError, 'A value is required.' if value.nil? || value.strip.empty?
  value.strip
end

def post(path, fields, token = nil)
  uri = URI(ORIGIN + path)
  request = Net::HTTP::Post.new(uri)
  request['Content-Type'] = 'application/json'
  request['Authorization'] = "Bearer #{token}" if token
  request.body = JSON.generate(fields)
  response = Net::HTTP.start(uri.host, uri.port, use_ssl: true, open_timeout: 10, read_timeout: 15) do |http|
    http.request(request)
  end
  unless response.is_a?(Net::HTTPSuccess)
    message = "Stitch #{path} returned HTTP #{response.code}."
    if path == '/api/v1/payment-links' && response.code == '400' && !response.body.to_s.empty?
      detail = response.body.to_s.gsub(token, '[redacted]').gsub(/[[:cntrl:]]/, ' ')
      message += " Validation response: #{detail[0, 2000]}"
    end
    raise message
  end
  result = JSON.parse(response.body)
  raise 'Stitch did not confirm success.' unless result['success'] == true && result['data'].is_a?(Hash)
  result['data']
end

begin
  return_url = URI(prompt('Exact HTTPS return URL registered in Stitch: '))
  unless return_url.is_a?(URI::HTTPS) && return_url.host && !return_url.userinfo && !return_url.query && !return_url.fragment
    raise ArgumentError, 'Enter the registered HTTPS URL without a query or fragment.'
  end
  client_id = prompt('Stitch test client ID: ')
  raise ArgumentError, 'Use a Stitch Express test client ID starting with test-.' unless client_id.start_with?('test-')
  secret = prompt('Stitch test client secret: ', secret: true)
  token = post('/api/v1/token', {clientId: client_id, clientSecret: secret, scope: 'client_paymentrequest'})['accessToken']
  raise 'Stitch did not return an access token.' unless token.is_a?(String) && !token.empty?
  reference = "thinkin-sounds-test-#{SecureRandom.uuid}"
  payment = post('/api/v1/payment-links', {amount: 5000, payerName: 'Thinkin Sounds Test', merchantReference: reference}, token)['payment']
  unless payment.is_a?(Hash) && payment['id'] && payment['amount'] == 5000 && payment['status'] == 'PENDING'
    raise 'Stitch returned an unexpected payment link result.'
  end
  checkout = URI(payment.fetch('link'))
  unless checkout.is_a?(URI::HTTPS) && checkout.host == 'express.stitch.money' && checkout.port == 443 && !checkout.userinfo
    raise 'Stitch returned an unexpected checkout URL.'
  end
  params = URI.decode_www_form(checkout.query.to_s).reject { |key, _| key == 'redirect_url' }
  checkout.query = URI.encode_www_form(params + [['redirect_url', return_url.to_s]])
  puts "R50.00 sandbox checkout: #{checkout}"
  puts "Payment link ID: #{payment['id']}"
rescue URI::InvalidURIError
  abort 'The return URL or checkout URL is invalid.'
rescue JSON::ParserError, KeyError, TypeError
  abort 'Stitch returned an unexpected response.'
rescue ArgumentError, RuntimeError => error
  abort error.message
rescue IOError, SystemCallError, SocketError, Timeout::Error, OpenSSL::SSL::SSLError
  abort 'The request to Stitch could not be completed. Check your connection.'
end
